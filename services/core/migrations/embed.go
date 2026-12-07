package migrations

import "embed"

// FS contains the SQL migrations compiled into the Core Service binary so that
// upgrades do not depend on loose files beside the executable.
//
//go:embed *.sql
var FS embed.FS
