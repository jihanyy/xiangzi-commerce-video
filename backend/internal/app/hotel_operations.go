package app

import (
	_ "embed"
	"encoding/json"
	"net/url"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"yingce/backend/internal/kernel"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

//go:embed hotel_operations.json
var hotelDefaults []byte

const hotelSettingsKey = "hotel_operations_v1"

type HotelContent struct {
	ID                  string   `json:"id"`
	Kind                string   `json:"kind"`
	Enabled             bool     `json:"enabled"`
	Order               int      `json:"order"`
	Title               string   `json:"title"`
	Description         string   `json:"description,omitempty"`
	Prompt              string   `json:"prompt,omitempty"`
	Cover               string   `json:"cover,omitempty"`
	Channel             string   `json:"channel,omitempty"`
	ModelID             string   `json:"modelId,omitempty"`
	Styles              []string `json:"styles,omitempty"`
	Platform            string   `json:"platform,omitempty"`
	Scene               string   `json:"scene,omitempty"`
	Link                string   `json:"link,omitempty"`
	PublishedOn         string   `json:"publishedOn,omitempty"`
	Starts              string   `json:"starts,omitempty"`
	Ends                string   `json:"ends,omitempty"`
	Categories          string   `json:"categories,omitempty"`
	Cases               string   `json:"cases,omitempty"`
	Screenshots         []string `json:"screenshots,omitempty"`
	Steps               string   `json:"steps,omitempty"`
	Answer              string   `json:"answer,omitempty"`
	MaxSteps            int      `json:"maxSteps,omitempty"`
	MaxTasks            int      `json:"maxTasks,omitempty"`
	MaxSkills           int      `json:"maxSkills,omitempty"`
	MaxTools            int      `json:"maxTools,omitempty"`
	MaxMinutes          int      `json:"maxMinutes,omitempty"`
	MaxImages           *int     `json:"maxImages,omitempty"`
	MaxSearches         *int     `json:"maxSearches,omitempty"`
	ProposalTitle       string   `json:"proposalTitle,omitempty"`
	ProposalDescription string   `json:"proposalDescription,omitempty"`
	DisabledTools       []string `json:"disabledTools,omitempty"`
}

type hotelEntry struct {
	ID        string        `json:"id"`
	Draft     *HotelContent `json:"draft,omitempty"`
	Published *HotelContent `json:"published,omitempty"`
	UpdatedAt time.Time     `json:"updatedAt,omitempty"`
}

type HotelCatalog struct {
	Revision int          `json:"revision"`
	Entries  []hotelEntry `json:"entries"`
}

type HotelChange struct {
	Revision int          `json:"revision"`
	Action   string       `json:"action"`
	Content  HotelContent `json:"content"`
}

func (s *Service) hotelCatalog() (HotelCatalog, *model.SystemSetting, error) {
	var catalog HotelCatalog
	setting, err := s.repo.SystemSettingOptional(hotelSettingsKey)
	if err != nil {
		return catalog, nil, err
	}
	if setting != nil {
		err = json.Unmarshal([]byte(setting.ValueJSON), &catalog)
		return catalog, setting, err
	}
	var defaults []HotelContent
	if err := json.Unmarshal(hotelDefaults, &defaults); err != nil {
		return catalog, nil, err
	}
	for i := range defaults {
		catalog.Entries = append(catalog.Entries, hotelEntry{ID: defaults[i].ID, Published: &defaults[i]})
	}
	return catalog, nil, nil
}

func (catalog HotelCatalog) published(id string) *HotelContent {
	for _, entry := range catalog.Entries {
		if entry.ID == id {
			return entry.Published
		}
	}
	return nil
}

func (item HotelContent) active(today string) bool {
	return item.Enabled && (item.Starts == "" || item.Starts <= today) && (item.Ends == "" || today <= item.Ends)
}

func hotelToday() string {
	return time.Now().In(time.FixedZone("CST", 8*60*60)).Format(time.DateOnly)
}

func (s *Service) PublicHotelOperations() ([]HotelContent, error) {
	catalog, _, err := s.hotelCatalog()
	if err != nil {
		return nil, err
	}
	today := hotelToday()
	items := make([]HotelContent, 0, len(catalog.Entries))
	for _, entry := range catalog.Entries {
		item := entry.Published
		if item == nil || item.Kind == "rule" {
			continue
		}
		if item.Kind == "assistant" {
			items = append(items, HotelContent{ID: item.ID, Kind: item.Kind, Enabled: item.Enabled})
			continue
		}
		if item.Kind == "template" {
			items = append(items, HotelContent{ID: item.ID, Kind: item.Kind, Enabled: item.Enabled, Title: item.Title, Description: item.Description, ModelID: item.ModelID, Styles: item.Styles, Order: item.Order})
			continue
		}
		if !item.active(today) {
			continue
		}
		visible := HotelContent{ID: item.ID, Kind: item.Kind, Title: item.Title, Description: item.Description, Enabled: true, Order: item.Order}
		switch item.Kind {
		case "starter":
			visible.Prompt, visible.Cover, visible.Channel = item.Prompt, item.Cover, item.Channel
		case "guest":
			visible.Prompt, visible.Steps, visible.Answer = item.Prompt, item.Steps, item.Answer
			visible.ProposalTitle, visible.ProposalDescription = item.ProposalTitle, item.ProposalDescription
		case "notice":
			visible.Link = item.Link
		default:
			continue
		}
		if item.Kind == "starter" && item.Cover != "" && !slices.Contains(hotelCovers, item.Cover) {
			visible.Cover, err = (workbenchAdminGate{svc: s}).WorkbenchResourceAccess(item.Cover)
			if err != nil {
				visible.Cover = ""
			}
		}
		items = append(items, visible)
	}
	return items, nil
}

func (s *Service) AdminHotelOperations(actor *model.User) (HotelCatalog, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return HotelCatalog{}, err
	}
	catalog, _, err := s.hotelCatalog()
	return catalog, err
}

var hotelCovers = []string{"plan", "moments", "xiaohongshu", "short-video", "livestream", "member-group", "rewrite"}

func validateHotelContent(item HotelContent, publish bool) error {
	if strings.TrimSpace(item.Title) == "" || utf8.RuneCountInString(item.Title) > 100 || item.Order < 0 || item.Order > 99999 {
		return BadAuthRequest("请填写标题并检查排序")
	}
	if len(item.Prompt) > 48000 || len(item.Cases) > 24000 || len(item.Answer) > 24000 || len(item.Description) > 8000 || len(item.Categories) > 4000 || len(item.Link) > 2048 {
		return BadAuthRequest("内容过长，请缩短后保存")
	}
	if item.Link != "" {
		link, err := url.Parse(item.Link)
		if err != nil || link.Scheme != "https" || link.Hostname() == "" || link.User != nil {
			return BadAuthRequest("链接必须使用 HTTPS")
		}
	}
	for _, date := range []string{item.Starts, item.Ends, item.PublishedOn} {
		if date != "" {
			if _, err := time.Parse(time.DateOnly, date); err != nil {
				return BadAuthRequest("日期格式错误")
			}
		}
	}
	if item.Ends != "" && item.Ends < item.Starts {
		return BadAuthRequest("失效日期早于生效日期")
	}
	if len(item.Screenshots) > 3 || len(item.Styles) > 3 || len(item.DisabledTools) > 128 {
		return BadAuthRequest("选项数量超限")
	}
	if !publish {
		return nil
	}
	switch item.Kind {
	case "assistant":
		if item.MaxSearches != nil && (*item.MaxSearches < 0 || *item.MaxSearches > 100) {
			return BadAuthRequest("联网检索次数超出范围")
		}
		if item.MaxTools < 0 || item.MaxTools > 1000 || item.MaxMinutes < 0 || item.MaxMinutes > 1440 || (item.MaxImages != nil && (*item.MaxImages < 0 || *item.MaxImages > 100)) {
			return BadAuthRequest("工具、时长或生图上限无效")
		}
		if item.MaxSteps < 0 || item.MaxSteps > cloudAgentMaxStepsLimit || item.MaxTasks < 0 || item.MaxTasks > 100 || item.MaxSkills < 0 || item.MaxSkills > 10 {
			return BadAuthRequest("助手限制超出范围")
		}
		names := CloudAgentSupportedToolNames()
		for _, name := range item.DisabledTools {
			if !slices.Contains(names, name) {
				return BadAuthRequest("未知助手工具")
			}
		}
	case "guest":
		if utf8.RuneCountInString(item.ProposalTitle) > 120 || utf8.RuneCountInString(item.ProposalDescription) > 600 {
			return BadAuthRequest("配图建议过长")
		}
		if item.Enabled && (strings.TrimSpace(item.Prompt) == "" || strings.TrimSpace(item.Answer) == "" || strings.TrimSpace(item.Description) == "" || strings.TrimSpace(item.Steps) == "") {
			return BadAuthRequest("请填写提问、目标、步骤和示范回复")
		}
		if len(strings.Split(strings.TrimSpace(item.Steps), "\n")) > 8 {
			return BadAuthRequest("示例最多 8 个步骤")
		}
	case "starter":
		if strings.TrimSpace(item.Prompt) == "" || (item.Channel != "" && item.Channel != "朋友圈" && item.Channel != "小红书") {
			return BadAuthRequest("请填写预填内容并检查渠道")
		}
	case "notice":
		if strings.TrimSpace(item.Description) == "" {
			return BadAuthRequest("请填写公告正文")
		}
	case "rule":
		if !slices.Contains([]string{"携程", "美团", "飞猪", "抖音"}, item.Platform) || (item.Scene != "review" && item.Scene != "incident") || (item.Scene == "incident" && item.Platform != "携程" && item.Platform != "美团") {
			return BadAuthRequest("平台或规则用途无效")
		}
		if item.PublishedOn == "" || item.Starts == "" || (item.Link == "" && len(item.Screenshots) == 0) || strings.TrimSpace(item.Prompt) == "" {
			return BadAuthRequest("发布规则需填写发布日期、生效日期、来源和原文")
		}
		if item.Scene == "incident" && strings.TrimSpace(item.Categories) == "" {
			return BadAuthRequest("请填写报备分类")
		}
	case "template":
		if strings.TrimSpace(item.Prompt) == "" {
			return BadAuthRequest("请填写模板提示词")
		}
		if item.ID == "listing" {
			if len(item.Styles) == 0 {
				return BadAuthRequest("至少开放一种排版风格")
			}
			for _, style := range item.Styles {
				if !slices.Contains([]string{"business", "couple", "fashion"}, style) {
					return BadAuthRequest("未知排版风格")
				}
			}
		}
	default:
		return BadAuthRequest("无效的酒店运营类型")
	}
	return nil
}

func (s *Service) validateHotelResources(actor *model.User, item HotelContent) error {
	ids := slices.Clone(item.Screenshots)
	if item.Kind == "starter" && item.Cover != "" && !slices.Contains(hotelCovers, item.Cover) {
		ids = append(ids, item.Cover)
	}
	for _, id := range ids {
		resource, err := s.repo.ResourceForUser(actor.ID, id)
		if err != nil || resource.Status != model.ResourceStatusReady || resource.Kind != "image" {
			return BadAuthRequest("图片必须是当前管理员已上传的有效资源")
		}
	}
	if item.Kind == "template" && item.ModelID != "" {
		m, err := s.repo.LogicalModel(item.ModelID)
		if err != nil || !m.Enabled || m.Capability != "text" || m.ArchivedAt != nil {
			return BadAuthRequest("请选择已启用的系统文本模型")
		}
	}
	return nil
}

func (s *Service) ChangeHotelOperations(actor *model.User, change HotelChange) (HotelCatalog, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return HotelCatalog{}, err
	}
	catalog, previous, err := s.hotelCatalog()
	if err != nil {
		return catalog, err
	}
	conflict := &AppError{Status: 409, Code: 409, Message: "配置已被其他管理员修改，请刷新后重试"}
	if change.Revision != catalog.Revision {
		return catalog, conflict
	}
	item := change.Content
	item.Title = strings.TrimSpace(item.Title)
	index := slices.IndexFunc(catalog.Entries, func(entry hotelEntry) bool { return entry.ID == item.ID })
	if item.ID == "" {
		if !slices.Contains([]string{"starter", "rule", "notice"}, item.Kind) || len(catalog.Entries) >= 300 {
			return catalog, BadAuthRequest("无法新增此类型或数量已达上限")
		}
		item.ID = kernel.NewID()
		index = len(catalog.Entries)
		catalog.Entries = append(catalog.Entries, hotelEntry{ID: item.ID})
	} else if index < 0 {
		return catalog, conflict
	}
	entry := &catalog.Entries[index]
	old := entry.Published
	if entry.Draft != nil {
		old = entry.Draft
	}
	if old != nil && old.Kind != item.Kind {
		return catalog, BadAuthRequest("不能修改内容类型")
	}
	entry.UpdatedAt = time.Now().UTC()
	switch change.Action {
	case "draft", "publish":
		if err := validateHotelContent(item, change.Action == "publish"); err != nil {
			return catalog, err
		}
		if err := s.validateHotelResources(actor, item); err != nil {
			return catalog, err
		}
		if change.Action == "draft" {
			entry.Draft = &item
		} else {
			entry.Published = &item
			entry.Draft = nil
		}
	case "withdraw", "delete":
		if old == nil || !slices.Contains([]string{"starter", "rule", "notice"}, item.Kind) {
			return catalog, BadAuthRequest("固定配置请使用停用开关")
		}
		if change.Action == "withdraw" && entry.Published != nil {
			if entry.Draft == nil {
				entry.Draft = entry.Published
			}
			entry.Published = nil
		} else if change.Action == "delete" {
			catalog.Entries = slices.Delete(catalog.Entries, index, index+1)
		} else {
			return catalog, conflict
		}
	default:
		return catalog, BadAuthRequest("无效操作")
	}
	catalog.Revision++
	raw, err := json.Marshal(catalog)
	if err != nil {
		return catalog, err
	}
	if len(raw) > 4<<20 {
		return catalog, BadAuthRequest("配置总量超出限制，请整理过期内容")
	}
	next := &model.SystemSetting{Key: hotelSettingsKey, ValueJSON: string(raw), UpdatedBy: actor.ID}
	expected := ""
	if previous != nil {
		expected = previous.ValueJSON
	}
	audit, err := newAdminAuditEvent(actor, "hotel_operations."+change.Action, item.Kind, item.ID, "更新酒店运营配置", map[string]any{"revision": catalog.Revision})
	if err != nil {
		return catalog, err
	}
	err = s.repo.Transaction(func(tx *repository.Repository) error {
		if err := tx.CompareAndSwapSystemSetting(next, expected, previous != nil, conflict); err != nil {
			return err
		}
		return tx.AppendAdminAudit(audit)
	})
	return catalog, err
}
