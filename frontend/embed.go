// Package frontend holds the web page files inside the program, so the server is a single self-contained file
// and works the same on a laptop and on a host that has no frontend folder next to it.
package frontend

import "embed"

//go:embed index.html sw.js css js
var Files embed.FS
