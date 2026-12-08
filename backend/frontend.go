// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package main

import (
	"os"
	"strings"

	"github.com/gin-gonic/gin"
)

// registerFrontendRoutes serves the installed dashboard without a separate web server.
func registerFrontendRoutes(r *gin.Engine, staticDir string) {
	if _, err := os.Stat(staticDir); err == nil {
		r.Static("/assets", staticDir+"/assets")
		r.Static("/opus", staticDir+"/opus")
		r.Static("/vendor", staticDir+"/vendor")
		r.StaticFile("/favicon.svg", staticDir+"/favicon.svg")
		r.StaticFile("/icons.svg", staticDir+"/icons.svg")
		r.NoRoute(func(c *gin.Context) {
			// Missing API responses and runtime assets must never become HTML.
			path := c.Request.URL.Path
			if path == "/api" || strings.HasPrefix(path, "/api/") || strings.HasPrefix(path, "/assets/") || strings.HasPrefix(path, "/opus/") || strings.HasPrefix(path, "/vendor/") {
				c.JSON(404, gin.H{"error": "not found"})
				return
			}
			c.File(staticDir + "/index.html")
		})
	}
}
