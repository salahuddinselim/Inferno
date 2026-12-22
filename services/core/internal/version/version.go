package version

import "runtime"

const (
	Product = "INFERNO"
	Company = "SabrWare"
	Version = "0.2.0"
)

func UserAgent() string {
	return Product + "/" + Version + " (" + Company + "; " + runtime.GOOS + "-" + runtime.GOARCH + ")"
}
