package handler

import (
	"net/http"
	"time"

	"yingce/backend/internal/app"
	"yingce/backend/internal/model"
	"yingce/backend/internal/service"

	"github.com/gin-gonic/gin"
)

func RegisterHotelOperationsRoutes(r *gin.RouterGroup, svc *service.Service) {
	r.GET("/public/hotel-operations", func(c *gin.Context) {
		items, err := svc.PublicHotelOperations()
		if err != nil {
			failService(c, err)
			return
		}
		c.Header("Cache-Control", "no-store")
		ok(c, gin.H{"items": items})
	})
	r.POST("/ota/exports", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		if !enforceRateLimit(c, "ota-export:"+user.ID, 30, time.Minute) {
			return
		}
		var item model.HotelExport
		if err := decodeAgentJSON(c, &item, 1024); err != nil {
			fail(c, http.StatusBadRequest, err)
			return
		}
		if err := svc.RecordHotelExport(item); err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"ok": true})
	})
	admin := r.Group("/admin/hotel-operations")
	admin.GET("", func(c *gin.Context) {
		actor, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		catalog, err := svc.AdminHotelOperations(actor)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"catalog": catalog, "tools": app.CloudAgentSupportedToolNames()})
	})
	admin.POST("", func(c *gin.Context) {
		actor, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		var change app.HotelChange
		if err := decodeAgentJSON(c, &change, 256<<10); err != nil {
			fail(c, http.StatusBadRequest, err)
			return
		}
		catalog, err := svc.ChangeHotelOperations(actor, change)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"catalog": catalog})
	})
	admin.GET("/runs", func(c *gin.Context) {
		actor, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		tasks, err := svc.HotelRuns(actor, c.Query("module"))
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"items": tasks})
	})
	admin.GET("/exports", func(c *gin.Context) {
		actor, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		events, err := svc.HotelExports(actor)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"items": events})
	})
}
