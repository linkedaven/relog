// Watchlog: a personal library of the movies, series and anime you have watched, with details from TMDB and
// AniList, statistics, and friends. Standard library only.
//
// On a computer: go run ./cmd/api
// On Vercel: this file is the entry point, and the data lives in Upstash Redis (see the README).
package main

import (
	"context"
	"flag"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"runtime"
	"strings"
	"syscall"
	"time"

	"watchlog/backend"
)

func main() {
	cfgPath := flag.String("config", "config.json", "path of the config file")
	port := flag.Int("port", 0, "port to listen on (overrides the config file)")
	noBrowser := flag.Bool("no-browser", false, "do not open the browser")
	flag.Parse()

	explicit := false
	flag.Visit(func(f *flag.Flag) {
		if f.Name == "config" {
			explicit = true
		}
	})
	hosted := os.Getenv("VERCEL") != ""
	cfg, err := backend.LoadConfig(*cfgPath, explicit)
	if err != nil {
		dieOrExplain(err, hosted)
	}
	if *port != 0 {
		cfg.Port = *port
	}
	// A host such as Vercel says which port to use, and needs the program to listen on every address.
	if p := os.Getenv("PORT"); p != "" && *port == 0 {
		fmt.Sscanf(p, "%d", &cfg.Port)
		if cfg.Host == "127.0.0.1" {
			cfg.Host = "0.0.0.0"
		}
	}

	app, err := backend.Open(cfg)
	if err != nil {
		dieOrExplain(err, hosted)
	}

	addr := fmt.Sprintf("%s:%d", cfg.Host, cfg.Port)
	srv := &http.Server{Addr: addr, Handler: app.Handler(), ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 30 * time.Second, WriteTimeout: 60 * time.Second, IdleTimeout: 2 * time.Minute}

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	errc := make(chan error, 1)
	go func() { errc <- srv.ListenAndServe() }()

	link := fmt.Sprintf("http://%s:%d", cfg.Host, cfg.Port)
	if cfg.Host == "0.0.0.0" || cfg.Host == "" {
		link = fmt.Sprintf("http://127.0.0.1:%d", cfg.Port)
	}
	select {
	case err := <-errc:
		if strings.Contains(err.Error(), "address already in use") || strings.Contains(err.Error(), "Only one usage") {
			die(fmt.Errorf("port %d is already in use. Start with -port 9000 to use another one", cfg.Port))
		}
		die(err)
	case <-time.After(300 * time.Millisecond):
	}
	fmt.Println("Watchlog is running at", link)
	if cfg.RedisURL != "" {
		fmt.Println("Data is stored in Redis.")
	} else {
		fmt.Println("Data is stored in the folder", cfg.DataDir)
	}
	if cfg.TMDBKey == "" {
		fmt.Println("Note: no TMDB API key is set, so movies and series cannot be searched. Anime still works. See the README.")
	}
	if !hosted {
		fmt.Println("Press Ctrl+C to stop.")
		if !*noBrowser && os.Getenv("PORT") == "" {
			openBrowser(link)
		}
	}

	select {
	case <-stop:
	case err := <-errc:
		fmt.Fprintln(os.Stderr, "server stopped:", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	srv.Shutdown(ctx)
	app.Close()
	fmt.Println("Stopped.")
}

// dieOrExplain stops the program. On a host such as Vercel, where nobody sees the terminal, the program keeps
// running instead and shows the problem on every page, so the cause is visible in the browser.
func dieOrExplain(err error, hosted bool) {
	if !hosted {
		die(err)
	}
	msg := "Watchlog could not start: " + err.Error() + "\n"
	fmt.Fprint(os.Stderr, msg)
	port := os.Getenv("PORT")
	if port == "" {
		port = "3000"
	}
	http.ListenAndServe("0.0.0.0:"+port, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusServiceUnavailable)
		fmt.Fprint(w, msg)
	}))
	os.Exit(1)
}

func die(err error) {
	fmt.Fprintln(os.Stderr, "Error:", err)
	os.Exit(1)
}

func openBrowser(link string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", link)
	case "darwin":
		cmd = exec.Command("open", link)
	default:
		cmd = exec.Command("xdg-open", link)
	}
	_ = cmd.Start()
}
