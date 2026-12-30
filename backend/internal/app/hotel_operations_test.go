package app

import (
	"encoding/json"
	"strings"
	"testing"

	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

func TestHotelOperationsPublicationAndPrivateRules(t *testing.T) {
	db := newSQLiteTestDB(t)
	if err := db.AutoMigrate(&model.SystemSetting{}, &model.AdminAuditEvent{}); err != nil {
		t.Fatal(err)
	}
	svc := &Service{repo: repository.New(db)}
	admin := &model.User{ID: "admin", Role: model.UserRoleAdmin}
	user := &model.User{ID: "user", Role: model.UserRoleUser}
	catalog, err := svc.AdminHotelOperations(admin)
	if err != nil {
		t.Fatal(err)
	}
	save := func(action string, item HotelContent) {
		t.Helper()
		next, err := svc.ChangeHotelOperations(admin, HotelChange{Action: action, Revision: catalog.Revision, Content: item})
		if err != nil {
			t.Fatal(err)
		}
		catalog = next
	}
	template := *catalog.published("review")
	template.Title = "新名称"
	template.Prompt = "管理员专用模板"
	save("draft", template)
	if _, err := svc.AdminHotelOperations(user); err == nil {
		t.Fatal("non-admin read private catalog")
	}
	if _, err := svc.ChangeHotelOperations(user, HotelChange{Action: "publish", Revision: catalog.Revision, Content: template}); err == nil {
		t.Fatal("non-admin published template")
	}
	if _, err := svc.ChangeHotelOperations(admin, HotelChange{Action: "publish", Revision: 0, Content: template}); err == nil {
		t.Fatal("stale edit succeeded")
	}
	visible, err := svc.PublicHotelOperations()
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range visible {
		if item.ID == "review" && (item.Title == template.Title || item.Prompt != "") {
			t.Fatal("draft or prompt exposed")
		}
	}
	save("publish", template)
	rule := HotelContent{Kind: "rule", Title: "参考规则", Enabled: true, Platform: "携程", Scene: "review", Prompt: "内部规则原文", Link: "https://example.org", PublishedOn: "2020-01-01", Starts: "2020-01-01"}
	save("publish", rule)
	rule.Platform = "美团"
	rule.Prompt = "其他平台"
	save("publish", rule)
	rule.Platform = "携程"
	rule.Ends = "2020-12-31"
	rule.Prompt = "已过期"
	save("publish", rule)
	rule.Prompt = "草稿"
	save("draft", rule)
	visible, err = svc.PublicHotelOperations()
	if err != nil {
		t.Fatal(err)
	}
	raw, err := json.Marshal(visible)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), "内部规则原文") || strings.Contains(string(raw), "管理员专用模板") || !strings.Contains(string(raw), "新名称") {
		t.Fatal("incorrect public projection")
	}
	prompt, err := svc.hotelPrompt(canvasGenerationInput{Prompt: `{"platform":"携程","context":"客人反馈"}`, Metadata: map[string]any{"source": "ota", "stage": "review", "platform": "携程"}})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(prompt, "内部规则原文") || !strings.Contains(prompt, "管理员专用模板") || strings.Contains(prompt, "其他平台") || strings.Contains(prompt, "已过期") || strings.Contains(prompt, "草稿") {
		t.Fatal("incorrect rule selection")
	}
}
