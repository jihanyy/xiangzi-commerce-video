package workbench

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"yingce/backend/internal/model"
)

func TestEnsureBuiltinCatalogPublishesImageAndVideoPresets(t *testing.T) {
	svc, db, _ := newWorkbenchTest(t)
	if err := svc.EnsureBuiltinCatalog(); err != nil {
		t.Fatal(err)
	}
	var hotel []builtinToolSeed
	if err := json.Unmarshal(hotelCatalogJSON, &hotel); err != nil {
		t.Fatal(err)
	}
	expected := map[string]int{KindImage: 50, KindVideo: 28}
	hotelKeys := make(map[string]bool, len(hotel))
	for _, entry := range hotel {
		expected[entry.Kind]++
		hotelKeys[entry.Key] = true
	}
	for _, kind := range []string{KindImage, KindVideo} {
		tools, err := svc.PublicTools(kind)
		if err != nil {
			t.Fatal(err)
		}
		if len(tools) != expected[kind]+1 {
			t.Fatalf("builtin %s tools=%d, want %d plus the free entry", kind, len(tools), expected[kind])
		}
		for _, tool := range tools {
			if tool.FreeCreation {
				if tool.BuiltinCoverKey != "free-"+kind || len(tool.Presets) != 0 {
					t.Fatalf("invalid free entry: %#v", tool)
				}
				continue
			}
			if hotelKeys[tool.BuiltinCoverKey] {
				if tool.BuiltinCoverKey == "" {
					t.Fatalf("missing hotel template or cover: %s", tool.Name)
				}
			} else if len(tool.Presets) != 3 {
				t.Fatalf("tool %s has %d public presets, want 3", tool.ID, len(tool.Presets))
			}
			for _, preset := range tool.Presets {
				if preset.ToolID != tool.ID || preset.PromptTemplate == "" || !preset.Enabled {
					t.Fatalf("unusable public preset: %#v", preset)
				}
			}
		}
	}
	var count int64
	if err := db.Model(&model.WorkbenchTool{}).Count(&count).Error; err != nil {
		t.Fatal(err)
	}
	if count < 2 {
		t.Fatalf("tool count=%d", count)
	}
}

func TestHotelTemplatesPreservePromptsAndCovers(t *testing.T) {
	var entries []builtinToolSeed
	if err := json.Unmarshal(hotelCatalogJSON, &entries); err != nil {
		t.Fatal(err)
	}
	svc, _, _ := newWorkbenchTest(t)
	if err := svc.EnsureBuiltinCatalog(); err != nil {
		t.Fatal(err)
	}
	tools := make(map[string]ToolView)
	for _, kind := range []string{KindImage, KindVideo} {
		list, err := svc.PublicTools(kind)
		if err != nil {
			t.Fatal(err)
		}
		for _, tool := range list {
			tools[tool.BuiltinCoverKey] = tool
		}
	}
	for _, entry := range entries {
		tool := tools[entry.Key]
		if tool.CategoryID != entry.CategoryID || tool.Kind != entry.Kind {
			t.Fatalf("invalid hotel category: %s", entry.Key)
		}
		if entry.Kind == KindVideo {
			slots := tool.InputContract.Slots
			if len(slots) != 1 || slots[0].Name != entry.InputOne || slots[0].MinCount != entry.MinCount || slots[0].MaxCount != entry.MaxCount || len(slots[0].MediaTypes) != 1 || slots[0].MediaTypes[0] != KindImage {
				t.Fatalf("invalid hotel video references: %s", entry.Key)
			}
		}
		if entry.Kind == KindVideo && entry.Prompt == "" {
			if len(tool.Presets) != 0 || !tool.InputContract.PromptRequired {
				t.Fatalf("expected user-written video prompt: %s", entry.Key)
			}
		} else if len(tool.Presets) != 1+len(entry.Options) || tool.Presets[0].PromptTemplate != entry.Prompt {
			t.Fatalf("invalid hotel template: %s", entry.Key)
		}
		for i, option := range entry.Options {
			preset := tool.Presets[i+1]
			if preset.Name != option.Name || preset.PromptTemplate != entry.Prompt+"\n"+option.Prompt {
				t.Fatalf("invalid hotel option: %s/%s", entry.Key, option.Name)
			}
		}
		if _, err := os.Stat(filepath.Join("..", "..", "..", "web", "public", "workbench-covers", entry.Key+".webp")); err != nil {
			t.Fatal(err)
		}
	}
}

func TestHotelCategoryMovePreservesAdminEdits(t *testing.T) {
	svc, db, _ := newWorkbenchTest(t)
	tools, _, err := builtinCatalog()
	if err != nil {
		t.Fatal(err)
	}
	for _, tool := range tools {
		if tool.CategoryID != "dining" && tool.CategoryID != "event-marketing" {
			continue
		}
		previous := tool
		previous.CategoryID = "hotel"
		if tool.CategoryID == "event-marketing" {
			previous.Version = 2
			previous.UpdatedBy = "admin"
		}
		if err := db.Create(&previous).Error; err != nil {
			t.Fatal(err)
		}
	}
	for range 2 {
		if err := svc.EnsureBuiltinCatalog(); err != nil {
			t.Fatal(err)
		}
	}
	for _, tool := range tools {
		if tool.CategoryID != "dining" && tool.CategoryID != "event-marketing" {
			continue
		}
		got, err := svc.repo.WorkbenchTool(tool.ID)
		if err != nil {
			t.Fatal(err)
		}
		if tool.CategoryID == "dining" && got.CategoryID != "dining" {
			t.Fatalf("dining template still in %s: %s", got.CategoryID, got.Name)
		}
		if tool.CategoryID == "event-marketing" && (got.CategoryID != "hotel" || got.Version != 2 || got.UpdatedBy != "admin") {
			t.Fatalf("admin category changed: %s", got.Name)
		}
	}
}

func TestRetiredDramaToolsLeaveBothCatalogsAndCannotGenerate(t *testing.T) {
	svc, db, _ := newWorkbenchTest(t)
	admin := &model.User{ID: "admin", Role: model.UserRoleAdmin}
	archived := []model.WorkbenchTool{
		{ID: builtinCatalogID("tool/drama-color-script"), Kind: KindVideo, CategoryID: "enhancement", Name: "自定义色彩工具", Enabled: true},
		{ID: "old-import", Kind: KindVideo, CategoryID: "short-video", Name: "自定义开场", Enabled: true, CapabilityJSON: `{"catalogSeedKey":"catalog-2026-10-drama-vertical-hook"}`},
		{ID: "custom-drama", Kind: KindVideo, CategoryID: "short-video", Name: "短剧封面", Enabled: true},
		{ID: "old-storyboard", Kind: KindVideo, CategoryID: "storyboard", Name: "分镜", Enabled: true},
	}
	active := model.WorkbenchTool{ID: "generic-video", Kind: KindVideo, CategoryID: "short-video", Name: "参考图轻动作", Enabled: true}
	for _, item := range append(archived, active) {
		if err := db.Create(&item).Error; err != nil {
			t.Fatal(err)
		}
	}
	for _, item := range archived {
		if _, err := svc.ResolveTask("user", TaskInput{Kind: KindVideo, ToolID: item.ID, Prompt: "test"}); err == nil || !strings.Contains(err.Error(), "未开放") {
			t.Fatalf("retired tool %q was not rejected: %v", item.ID, err)
		}
	}
	if err := svc.SetToolEnabled(admin, archived[0].ID, true); err == nil {
		t.Fatal("retired tool could be republished")
	}
	public, err := svc.PublicTools(KindVideo)
	if err != nil || len(public) != 1 || public[0].ID != active.ID {
		t.Fatalf("public catalog = %#v, %v", public, err)
	}
	tools, err := svc.AdminTools(admin, "")
	if err != nil || len(tools) != 1 || tools[0].ID != active.ID {
		t.Fatalf("admin catalog = %#v, %v", tools, err)
	}
	var count int64
	if err := db.Model(&model.WorkbenchTool{}).Count(&count).Error; err != nil || count != int64(len(archived)+1) {
		t.Fatalf("existing records were changed: %d, %v", count, err)
	}
}

func TestEnsureBuiltinCatalogIsRepeatableAndPreservesAdminState(t *testing.T) {
	svc, db, _ := newWorkbenchTest(t)
	seedTools, seedPresets, err := builtinCatalog()
	if err != nil {
		t.Fatal(err)
	}
	editedTool := seedTools[0]
	editedTool.Name = "管理员自定义名称"
	editedTool.Enabled = false
	editedTool.Version = 9
	editedPreset := seedPresets[0]
	editedPreset.Name = "管理员自定义预设"
	editedPreset.PromptTemplate = "管理员自己的提示词"
	editedPreset.Enabled = false
	editedPreset.Version = 6
	if err := db.Create(&editedTool).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&editedPreset).Error; err != nil {
		t.Fatal(err)
	}
	if err := svc.EnsureBuiltinCatalog(); err != nil {
		t.Fatal(err)
	}
	var firstTools, firstPresets int64
	if err := db.Model(&model.WorkbenchTool{}).Count(&firstTools).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&model.WorkbenchPreset{}).Count(&firstPresets).Error; err != nil {
		t.Fatal(err)
	}
	if err := svc.EnsureBuiltinCatalog(); err != nil {
		t.Fatal(err)
	}
	var secondTools, secondPresets int64
	if err := db.Model(&model.WorkbenchTool{}).Count(&secondTools).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&model.WorkbenchPreset{}).Count(&secondPresets).Error; err != nil {
		t.Fatal(err)
	}
	if firstTools != secondTools || firstPresets != secondPresets {
		t.Fatalf("repeat seed changed counts: tools %d/%d presets %d/%d", firstTools, secondTools, firstPresets, secondPresets)
	}
	var gotTool model.WorkbenchTool
	if err := db.First(&gotTool, "id = ?", editedTool.ID).Error; err != nil {
		t.Fatal(err)
	}
	if gotTool.Name != editedTool.Name || gotTool.Enabled != editedTool.Enabled || gotTool.Version != editedTool.Version {
		t.Fatalf("admin tool changed: %#v", gotTool)
	}
	var gotPreset model.WorkbenchPreset
	if err := db.First(&gotPreset, "id = ?", editedPreset.ID).Error; err != nil {
		t.Fatal(err)
	}
	if gotPreset.Name != editedPreset.Name || gotPreset.PromptTemplate != editedPreset.PromptTemplate || gotPreset.Enabled != editedPreset.Enabled || gotPreset.Version != editedPreset.Version {
		t.Fatalf("admin preset changed: %#v", gotPreset)
	}
}
