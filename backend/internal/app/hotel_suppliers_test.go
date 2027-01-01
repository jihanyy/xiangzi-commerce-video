package app

import (
	"encoding/json"
	"strings"
	"testing"

	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

func TestSupplierAccessAndPublication(t *testing.T) {
	db := newSQLiteTestDB(t)
	if err := db.AutoMigrate(&model.SystemSetting{}, &model.AdminAuditEvent{}, &model.Resource{}); err != nil {
		t.Fatal(err)
	}
	svc := &Service{repo: repository.New(db)}
	admin := &model.User{ID: "admin", Role: model.UserRoleAdmin}
	buyer := &model.User{ID: "buyer", Role: model.UserRoleUser}
	if _, err := svc.AdminSuppliers(buyer); err == nil {
		t.Fatal("buyer accessed administration")
	}
	catalog, err := svc.AdminSuppliers(admin)
	if err != nil {
		t.Fatal(err)
	}
	if len(catalog.Items) != 0 {
		t.Fatal("new directory should be empty")
	}
	if err := db.Create(&model.Resource{ID: "admin-photo", UserID: admin.ID, Kind: "image", Status: model.ResourceStatusReady, Size: 120}).Error; err != nil {
		t.Fatal(err)
	}
	item := HotelSupplier{
		Name: "测试供应商", ContactName: "测试联系人", ContactPhone: "400-000-1234", Published: true,
		Products: []SupplyProduct{{
			Category: supplyCategories[0].Key, Name: "测试商品", Spec: "测试规格", Images: []string{"admin-photo"},
			SupplyPrice: "1.20", SupplyUnit: "份", RetailPrice: "2.90", RetailUnit: "份", Minimum: "10", MinimumUnit: "箱",
		}},
	}
	change := SupplierChange{Action: "save", Supplier: item}
	if err := svc.ChangeSupplier(buyer, change); err == nil {
		t.Fatal("buyer edited supplier")
	}
	if err := svc.ChangeSupplier(admin, change); err != nil {
		t.Fatal(err)
	}
	svc = &Service{repo: repository.New(db)}
	catalog, err = svc.AdminSuppliers(admin)
	if err != nil || len(catalog.Items) != 1 {
		t.Fatalf("saved supplier missing after restart: %v", err)
	}
	item = catalog.Items[0]
	change.Supplier = item
	if err := svc.ChangeSupplier(admin, change); err != nil {
		t.Fatal(err)
	}
	if err := svc.ChangeSupplier(admin, change); err == nil {
		t.Fatal("stale revision accepted")
	}
	product := item.Products[0]
	public, err := svc.SupplyDirectory(nil)
	if err != nil {
		t.Fatal(err)
	}
	data, err := json.Marshal(public)
	if err != nil {
		t.Fatal(err)
	}
	for _, field := range []string{"retailPrice", "supplyPrice", "contactPhone", "contactName", "images", "minimum", "spec", "2.90", "测试联系人"} {
		if strings.Contains(string(data), field) {
			t.Fatalf("guest projection includes %s", field)
		}
	}
	if _, err := svc.SupplierDetail(nil, item.ID, product.Category, product.ID); err == nil {
		t.Fatal("guest accessed detail")
	}
	detail, err := svc.SupplierDetail(buyer, item.ID, product.Category, product.ID)
	if err != nil || detail.Product == nil || detail.Product.RetailPrice != "2.90" || detail.ContactName != item.ContactName {
		t.Fatalf("buyer detail: %v", err)
	}
	if _, err := svc.SupplierDetail(buyer, item.ID, "unknown", product.ID); err == nil {
		t.Fatal("wrong category accepted")
	}
	item.Revision++
	if err := svc.ChangeSupplier(admin, SupplierChange{Action: "hide", Supplier: item}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.SupplierDetail(buyer, item.ID, product.Category, product.ID); err == nil {
		t.Fatal("hidden product accessible")
	}
	item.Revision++
	if err := svc.ChangeSupplier(admin, SupplierChange{Action: "publish", Supplier: item}); err != nil {
		t.Fatal(err)
	}
	second := item
	second.ID, second.Revision = "", 0
	second.Products = []SupplyProduct{product}
	second.Products[0].ID = ""
	second.Products[0].Images = []string{"admin-photo"}
	second.Covers = nil
	if err := svc.ChangeSupplier(admin, SupplierChange{Action: "save", Supplier: second}); err == nil {
		t.Fatal("duplicate category published")
	}
}
