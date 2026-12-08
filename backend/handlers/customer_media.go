// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"github.com/gin-gonic/gin"
	"wa-assistant/backend/customermedia"
)

func GetMediaStatus(c *gin.Context) { c.JSON(200, customermedia.Status()) }
