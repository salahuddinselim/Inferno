import type { ProtectionService } from "@/services/interfaces";
import type { ProtectionData, RouterGuidanceData } from "@/types";
import { delay, loadPreview, savePreview } from "./storage";

function current(): ProtectionData {
  return loadPreview().protection;
}

function transition(patch: Partial<ProtectionData>): ProtectionData {
  const next = { ...current(), ...patch };
  savePreview({ protection: next });
  return next;
}

export const mockProtectionService: ProtectionService = {
  getState: () => delay(current(), 240),

  async setEnabled(enabled: boolean) {
    if (!enabled) {
      return delay(transition({ state: "inactive" }), 180);
    }
    transition({ state: "starting" });
    await new Promise((resolve) => window.setTimeout(resolve, 750));
    return delay(transition({ state: "protected", lastVerified: new Date().toISOString() }), 120);
  },

  async setMode(mode) {
    transition({ mode });
    if (mode === "network" && !current().networkConfigured) {
      return delay(transition({ state: "not-configured" }), 180);
    }
    return delay(current(), 180);
  },

  async getRouterGuidance(): Promise<RouterGuidanceData> {
    const data = current();
    const lanAddresses = data.network.dnsServers.length > 0 ? data.network.dnsServers : ["192.168.1.100"];
    return delay({
      lanAddresses,
      instructions: "Configure your router's DHCP server to assign the INFERNO machine's IP as the primary DNS server for all clients. Alternatively, configure each device manually to use the INFERNO IP as DNS.",
      commonRouters: [
        {
          name: "ASUS (AsusWRT/Merlin)",
          configSteps: [
            "Go to LAN > DHCP Server",
            "Set 'DNS Server 1' to the INFERNO machine's LAN IP",
            "Apply and restart DHCP",
          ],
        },
        {
          name: "Ubiquiti UniFi",
          configSteps: [
            "Go to Settings > Networks > Your LAN",
            "Set 'DHCP Name Server' to 'Manual' and enter the INFERNO IP",
            "Save and provision devices",
          ],
        },
        {
          name: "OpenWrt",
          configSteps: [
            "Go to Network > DHCP and DNS",
            "Set 'DNS forwardings' to the INFERNO IP",
            "Or edit /etc/config/dhcp: option dhcp_option '6,<INFERNO_IP>'",
          ],
        },
        {
          name: "pfSense/OPNsense",
          configSteps: [
            "Go to Services > DHCP Server > LAN",
            "Set 'DNS Servers' to the INFERNO IP",
            "Save and Apply",
          ],
        },
        {
          name: "Generic Router (Manual Device Config)",
          configSteps: [
            "On each device, set DNS to the INFERNO machine's LAN IP",
            "Windows: Network Adapter > IPv4 > Use DNS: <INFERNO_IP>",
            "macOS: Network > Advanced > DNS > + <INFERNO_IP>",
            "Linux: /etc/resolv.conf or NetworkManager: nameserver <INFERNO_IP>",
          ],
        },
      ],
      source: "preview",
    }, 240);
  },
};
