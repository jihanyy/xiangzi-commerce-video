package handler

import (
	"net/http"

	"yingce/backend/internal/app"
	"yingce/backend/internal/model"
	"yingce/backend/internal/service"

	"github.com/gin-gonic/gin"
)

func RegisterHotelSuppliersRoutes(r *gin.RouterGroup, svc *service.Service) {
	directory := func(c *gin.Context, user *model.User) {
		items, err := svc.SupplyDirectory(user)
		if err != nil {
			failService(c, err)
			return
		}
		c.Header("Cache-Control", "private, no-store")
		ok(c, gin.H{"items": items})
	}
	r.GET("/public/hotel-suppliers", func(c *gin.Context) { directory(c, nil) })
	r.GET("/hotel-suppliers", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		directory(c, user)
	})
	r.GET("/hotel-suppliers/:id", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		detail, err := svc.SupplierDetail(user, c.Param("id"), c.Query("category"), c.Query("product"))
		if err != nil {
			failService(c, err)
			return
		}
		c.Header("Cache-Control", "private, no-store")
		ok(c, detail)
	})
	admin := r.Group("/admin/hotel-suppliers")
	admin.GET("", func(c *gin.Context) {
		actor, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		result, err := svc.AdminSuppliers(actor)
		if err != nil {
			failService(c, err)
			return
		}
		c.Header("Cache-Control", "private, no-store")
		ok(c, result)
	})
	admin.POST("", func(c *gin.Context) {
		actor, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		if err := svc.RequireAdmin(actor); err != nil {
			failService(c, err)
			return
		}
		var change app.SupplierChange
		if err := decodeAgentJSON(c, &change, 1<<20); err != nil {
			fail(c, http.StatusBadRequest, err)
			return
		}
		if err := svc.ChangeSupplier(actor, change); err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"ok": true})
	})
}
