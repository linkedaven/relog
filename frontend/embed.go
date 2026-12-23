// Package frontend holds the web page files inside the program, so the server is a single self-contained file
// and works the same on a laptop and on a host that has no frontend folder next to it.
package frontend

import "embed"

// dist is the React app built by Vite (cd web && pnpm build). "all:" keeps files that start with _ or .
//
//go:embed all:dist
var Files embed.FS
