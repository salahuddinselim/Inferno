package policy

import (
	"fmt"
	"strconv"
	"strings"
	"time"
)

// Schedule blocks the listed categories during a weekly window. Start and
// End are "HH:MM" local time; when End precedes Start the window spans
// midnight.
type Schedule struct {
	ID         string
	Name       string
	Days       []time.Weekday
	Start      string
	End        string
	Categories []string
	Devices    []string
	Enabled    bool
}

type compiledSchedule struct {
	schedule   Schedule
	days       map[time.Weekday]bool
	start, end time.Duration
	categories map[string]bool
	devices    map[string]bool
}

func compileSchedule(schedule Schedule) (compiledSchedule, error) {
	start, err := parseClock(schedule.Start)
	if err != nil {
		return compiledSchedule{}, fmt.Errorf("start: %w", err)
	}
	end, err := parseClock(schedule.End)
	if err != nil {
		return compiledSchedule{}, fmt.Errorf("end: %w", err)
	}
	if start == end {
		return compiledSchedule{}, fmt.Errorf("start and end must differ")
	}
	compiled := compiledSchedule{
		schedule:   schedule,
		days:       make(map[time.Weekday]bool),
		start:      start,
		end:        end,
		categories: make(map[string]bool),
		devices:    make(map[string]bool),
	}
	for _, day := range schedule.Days {
		compiled.days[day] = true
	}
	for _, category := range schedule.Categories {
		compiled.categories[strings.ToLower(category)] = true
	}
	for _, device := range schedule.Devices {
		compiled.devices[device] = true
	}
	return compiled, nil
}

func parseClock(value string) (time.Duration, error) {
	parts := strings.Split(value, ":")
	if len(parts) != 2 {
		return 0, fmt.Errorf("expected HH:MM, got %q", value)
	}
	hour, err := strconv.Atoi(parts[0])
	if err != nil || hour < 0 || hour > 23 {
		return 0, fmt.Errorf("invalid hour in %q", value)
	}
	minute, err := strconv.Atoi(parts[1])
	if err != nil || minute < 0 || minute > 59 {
		return 0, fmt.Errorf("invalid minute in %q", value)
	}
	return time.Duration(hour)*time.Hour + time.Duration(minute)*time.Minute, nil
}

func (c compiledSchedule) active(now time.Time) bool {
	if !c.schedule.Enabled {
		return false
	}
	clock := time.Duration(now.Hour())*time.Hour + time.Duration(now.Minute())*time.Minute + time.Duration(now.Second())*time.Second
	today := now.Weekday()
	yesterday := (today + 6) % 7
	if c.start <= c.end {
		return c.days[today] && clock >= c.start && clock < c.end
	}
	// Overnight window: the pre-midnight part belongs to today, the
	// post-midnight part to yesterday's schedule.
	return (c.days[today] && clock >= c.start) || (c.days[yesterday] && clock < c.end)
}

func (c compiledSchedule) appliesToDevice(deviceID string) bool {
	if len(c.devices) == 0 {
		return true
	}
	return c.devices[deviceID]
}

func (c compiledSchedule) hasCategory(category string) bool {
	return c.categories[category]
}
