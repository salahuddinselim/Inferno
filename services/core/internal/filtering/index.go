// Package filtering owns domain normalization and the in-memory blocklist
// index. The index is swapped atomically so a blocklist update never exposes
// a partially built list to the resolver.
package filtering

import (
	"errors"
	"fmt"
	"strings"
	"sync/atomic"

	"golang.org/x/net/idna"
)

var (
	// ErrEmptyDomain is returned when a domain normalizes to nothing.
	ErrEmptyDomain = errors.New("filtering: empty domain")
	// ErrInvalidDomain is returned for names that are not valid hostnames.
	ErrInvalidDomain = errors.New("filtering: invalid domain")
)

// NormalizeDomain canonicalizes a domain for matching: trimmed, IDNA ASCII
// form, lowercase and without a trailing dot.
func NormalizeDomain(domain string) (string, error) {
	domain = strings.TrimSpace(domain)
	domain = strings.TrimSuffix(domain, ".")
	if domain == "" {
		return "", ErrEmptyDomain
	}
	ascii, err := idna.Lookup.ToASCII(domain)
	if err != nil {
		return "", fmt.Errorf("%w: %q: %v", ErrInvalidDomain, domain, err)
	}
	ascii = strings.ToLower(strings.TrimSuffix(ascii, "."))
	if err := ValidateDomain(ascii); err != nil {
		return "", err
	}
	return ascii, nil
}

// ValidateDomain checks an already-normalized ASCII hostname.
func ValidateDomain(domain string) error {
	if domain == "" || len(domain) > 253 {
		return fmt.Errorf("%w: length %d", ErrInvalidDomain, len(domain))
	}
	for _, label := range strings.Split(domain, ".") {
		if label == "" || len(label) > 63 {
			return fmt.Errorf("%w: bad label length in %q", ErrInvalidDomain, domain)
		}
		if label[0] == '-' || label[len(label)-1] == '-' {
			return fmt.Errorf("%w: label starts or ends with '-' in %q", ErrInvalidDomain, domain)
		}
		for i := 0; i < len(label); i++ {
			c := label[i]
			if (c < 'a' || c > 'z') && (c < '0' || c > '9') && c != '-' {
				return fmt.Errorf("%w: bad character %q in %q", ErrInvalidDomain, c, domain)
			}
		}
	}
	return nil
}

// Index is an immutable domain→category map with suffix matching.
type Index struct {
	domains map[string]string
}

// NewIndex wraps domains. The map is not copied; callers must not mutate it
// after handing it over.
func NewIndex(domains map[string]string) *Index {
	if domains == nil {
		domains = map[string]string{}
	}
	return &Index{domains: domains}
}

// Match reports the category of the most specific suffix of name that is
// listed. Matching is subdomain-aware: a rule for example.com also matches
// ads.example.com but never notexample.com.
func (i *Index) Match(name string) (string, bool) {
	if i == nil {
		return "", false
	}
	name = strings.ToLower(strings.TrimSuffix(name, "."))
	for {
		if category, ok := i.domains[name]; ok {
			return category, true
		}
		dot := strings.IndexByte(name, '.')
		if dot < 0 {
			return "", false
		}
		name = name[dot+1:]
	}
}

// Size reports how many domains are indexed.
func (i *Index) Size() int {
	if i == nil {
		return 0
	}
	return len(i.domains)
}

// Matcher holds the active Index behind an atomic pointer so readers never
// lock and updates swap in a fully built index.
type Matcher struct {
	current atomic.Pointer[Index]
}

// NewMatcher returns an empty matcher.
func NewMatcher() *Matcher {
	m := &Matcher{}
	m.current.Store(NewIndex(nil))
	return m
}

// Load returns the active index.
func (m *Matcher) Load() *Index {
	return m.current.Load()
}

// Swap installs index and returns the previous one (nil-safe).
func (m *Matcher) Swap(index *Index) *Index {
	if index == nil {
		index = NewIndex(nil)
	}
	return m.current.Swap(index)
}

// Match consults the active index.
func (m *Matcher) Match(name string) (string, bool) {
	return m.current.Load().Match(name)
}

// Size reports the active index size.
func (m *Matcher) Size() int {
	return m.current.Load().Size()
}
