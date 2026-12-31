package app

import (
	_ "embed"
	"encoding/json"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"

	"yingce/backend/internal/kernel"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

//go:embed hotel_suppliers.json
var supplierSeed []byte

//go:embed hotel_supply_options.json
var supplyOptions []byte

const supplierKey = "hotel_suppliers_v1"

type SupplyProduct struct {
	ID          string   `json:"id"`
	Category    string   `json:"category"`
	Series      string   `json:"series"`
	Name        string   `json:"name"`
	Spec        string   `json:"spec"`
	SupplyPrice string   `json:"supplyPrice"`
	SupplyUnit  string   `json:"supplyUnit"`
	RetailPrice string   `json:"retailPrice"`
	RetailUnit  string   `json:"retailUnit"`
	Minimum     string   `json:"minimum"`
	MinimumUnit string   `json:"minimumUnit"`
	Images      []string `json:"images"`
}

type HotelSupplier struct {
	ID           string            `json:"id"`
	Revision     int               `json:"revision"`
	Published    bool              `json:"published"`
	Name         string            `json:"name"`
	ContactName  string            `json:"contactName"`
	ContactPhone string            `json:"contactPhone"`
	Categories   []string          `json:"categories"`
	Terms        []string          `json:"terms"`
	Partners     string            `json:"partners"`
	Notes        string            `json:"notes"`
	Covers       map[string]string `json:"covers"`
	Products     []SupplyProduct   `json:"products"`
}

type SupplierChange struct {
	Action   string        `json:"action"`
	Supplier HotelSupplier `json:"supplier"`
}

type SupplyCategory struct {
	Key   string `json:"key"`
	Name  string `json:"name"`
	Group string `json:"group"`
}

type SupplyCard struct {
	SupplyCategory
	SupplierID   string       `json:"supplierId"`
	SupplierName string       `json:"supplierName"`
	Cover        string       `json:"cover"`
	Products     []SupplyItem `json:"products"`
}

type SupplyItem struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Series      string `json:"series"`
	Cover       string `json:"cover"`
	RetailUnit  string `json:"retailUnit"`
	RetailPrice string `json:"retailPrice,omitempty"`
}

type SupplierDetail struct {
	Name         string         `json:"name"`
	ContactName  string         `json:"contactName"`
	ContactPhone string         `json:"contactPhone"`
	Terms        []string       `json:"terms"`
	Partners     string         `json:"partners"`
	Notes        string         `json:"notes"`
	Product      *SupplyProduct `json:"product,omitempty"`
}

var supplyCategories = func() []SupplyCategory {
	var options struct {
		Categories []SupplyCategory `json:"categories"`
	}
	if err := json.Unmarshal(supplyOptions, &options); err != nil {
		panic(err)
	}
	return options.Categories
}()

func supplierImages(item HotelSupplier) map[string]bool {
	ids := map[string]bool{}
	for _, id := range item.Covers {
		ids[id] = true
	}
	for _, product := range item.Products {
		for _, id := range product.Images {
			ids[id] = true
		}
	}
	return ids
}

var builtinSupplyImages = func() map[string]bool {
	var items []HotelSupplier
	if err := json.Unmarshal(supplierSeed, &items); err != nil {
		panic(err)
	}
	ids := map[string]bool{}
	for _, item := range items {
		for id := range supplierImages(item) {
			ids[id] = true
		}
	}
	return ids
}()

func (s *Service) suppliers() ([]HotelSupplier, *model.SystemSetting, error) {
	setting, err := s.repo.SystemSettingOptional(supplierKey)
	if err != nil {
		return nil, nil, err
	}
	raw := supplierSeed
	if setting != nil {
		raw = []byte(setting.ValueJSON)
	}
	var items []HotelSupplier
	err = json.Unmarshal(raw, &items)
	return items, setting, err
}

func (s *Service) supplyImage(id string) string {
	if id == "" {
		return ""
	}
	if builtinSupplyImages[id] {
		return "/hotel-suppliers/" + id + ".webp"
	}
	url, err := (workbenchAdminGate{svc: s}).WorkbenchResourceAccess(id)
	if err != nil {
		return ""
	}
	return url
}

func (s *Service) SupplyDirectory(user *model.User) ([]SupplyCard, error) {
	items, _, err := s.suppliers()
	if err != nil {
		return nil, err
	}
	cards := make([]SupplyCard, 0, len(supplyCategories))
	for _, category := range supplyCategories {
		for _, company := range items {
			if !company.Published {
				continue
			}
			card := SupplyCard{SupplyCategory: category, SupplierID: company.ID, SupplierName: company.Name}
			for _, product := range company.Products {
				if product.Category != category.Key {
					continue
				}
				row := SupplyItem{ID: product.ID, Name: product.Name, Series: product.Series, RetailUnit: product.RetailUnit, Cover: s.supplyImage(product.Images[0])}
				if user != nil {
					row.RetailPrice = product.RetailPrice
				}
				card.Products = append(card.Products, row)
			}
			if len(card.Products) > 0 {
				card.Cover = s.supplyImage(company.Covers[category.Key])
				cards = append(cards, card)
				break
			}
		}
	}
	return cards, nil
}

func (s *Service) SupplierDetail(user *model.User, id, category, productID string) (*SupplierDetail, error) {
	if user == nil {
		return nil, Unauthorized("登录后查看供货详情")
	}
	items, _, err := s.suppliers()
	if err != nil {
		return nil, err
	}
	for _, item := range items {
		if !item.Published || item.ID != id {
			continue
		}
		for _, product := range item.Products {
			if product.Category != category || category == "" || productID != "" && product.ID != productID {
				continue
			}
			detail := &SupplierDetail{Name: item.Name, ContactName: item.ContactName, ContactPhone: item.ContactPhone, Terms: item.Terms, Partners: item.Partners, Notes: item.Notes}
			if productID != "" {
				for i, image := range product.Images {
					product.Images[i] = s.supplyImage(image)
				}
				detail.Product = &product
			}
			return detail, nil
		}
	}
	return nil, NotFound("商品或供应商已下架")
}

type AdminSupplierCatalog struct {
	Items  []HotelSupplier   `json:"items"`
	Images map[string]string `json:"images"`
}

func (s *Service) AdminSuppliers(actor *model.User) (*AdminSupplierCatalog, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	items, _, err := s.suppliers()
	if err != nil {
		return nil, err
	}
	result := &AdminSupplierCatalog{Items: items, Images: map[string]string{}}
	for _, item := range items {
		for id := range supplierImages(item) {
			result.Images[id] = s.supplyImage(id)
		}
	}
	return result, nil
}

var supplierDigits = regexp.MustCompile(`[0-9]`)
var supplierPhone = regexp.MustCompile(`^\+?[0-9()（） -]{6,32}(\s*(转|#)\s*[0-9]{1,6})?$`)
var supplierPrice = regexp.MustCompile(`^[0-9]{1,10}(\.[0-9]{1,2})?$`)
var supplierMinimum = regexp.MustCompile(`^[0-9]{1,9}(\.[0-9]{1,3})?$`)

func supplierText(text string, limit int) bool {
	return strings.TrimSpace(text) != "" && utf8.RuneCountInString(text) <= limit
}

func validateSupplier(item *HotelSupplier) error {
	item.Name = strings.TrimSpace(item.Name)
	item.ContactName = strings.TrimSpace(item.ContactName)
	item.ContactPhone = strings.TrimSpace(item.ContactPhone)
	if !supplierText(item.Name, 120) || !supplierText(item.ContactName, 60) || !supplierPhone.MatchString(item.ContactPhone) || len(supplierDigits.FindAllString(item.ContactPhone, -1)) < 6 {
		return BadAuthRequest("请检查公司名称、联系人和电话")
	}
	if len(item.Products) < 1 || len(item.Products) > 500 || len(item.Categories) > 20 || len(item.Terms) > 20 || utf8.RuneCountInString(item.Partners) > 1000 || utf8.RuneCountInString(item.Notes) > 2000 {
		return BadAuthRequest("请检查商品数量、主营品类、供货条件及说明长度")
	}
	for _, text := range append(slices.Clone(item.Categories), item.Terms...) {
		if !supplierText(text, 80) {
			return BadAuthRequest("主营品类和供货条件每项最多 80 字")
		}
	}
	used := map[string]bool{}
	keys := map[[4]string]bool{}
	ids := map[string]bool{}
	for i := range item.Products {
		p := &item.Products[i]
		p.Name, p.Series, p.Spec = strings.TrimSpace(p.Name), strings.TrimSpace(p.Series), strings.TrimSpace(p.Spec)
		if !supplierText(p.Name, 120) || !supplierText(p.Spec, 160) || utf8.RuneCountInString(p.Series) > 120 || !supplierText(p.RetailUnit, 24) || !supplierText(p.SupplyUnit, 24) || !supplierText(p.MinimumUnit, 24) {
			return BadAuthRequest("请检查商品名称、规格、系列和单位")
		}
		if !supplierPrice.MatchString(p.SupplyPrice) || !supplierPrice.MatchString(p.RetailPrice) || !supplierMinimum.MatchString(p.Minimum) || !strings.ContainsAny(p.Minimum, "123456789") {
			return BadAuthRequest("价格最多两位小数，起订量须大于零且最多三位小数")
		}
		if len(p.Images) < 1 || len(p.Images) > 3 {
			return BadAuthRequest("每款商品需上传 1 至 3 张图片")
		}
		for i, id := range p.Images {
			if id == "" || slices.Contains(p.Images[:i], id) {
				return BadAuthRequest("商品图片为空或重复")
			}
		}
		key := [4]string{p.Category, p.Series, p.Name, p.Spec}
		if keys[key] || p.ID != "" && ids[p.ID] {
			return BadAuthRequest("商品重复，请检查品类、系列、名称和规格")
		}
		keys[key], ids[p.ID] = true, true
		if p.Category == "" {
			continue
		}
		index := slices.IndexFunc(supplyCategories, func(c SupplyCategory) bool { return c.Key == p.Category })
		if index < 0 {
			return BadAuthRequest("请选择有效的展示品类")
		}
		used[p.Category] = true
	}
	if len(item.Categories) == 0 {
		for _, category := range supplyCategories {
			if used[category.Key] {
				item.Categories = append(item.Categories, category.Name)
			}
		}
	}
	if len(item.Categories) == 0 {
		return BadAuthRequest("请填写主营品类或选择商品展示品类")
	}
	for key, id := range item.Covers {
		if !used[key] || id == "" {
			return BadAuthRequest("封面必须对应已选择的品类")
		}
	}
	return nil
}

func (s *Service) validateSupplierAssets(actor *model.User, old, item HotelSupplier) error {
	existing := supplierImages(old)
	for id := range supplierImages(item) {
		if existing[id] {
			continue
		}
		resource, err := s.repo.ResourceForUser(actor.ID, id)
		if err != nil || resource.Kind != "image" || resource.Status != model.ResourceStatusReady || resource.Size > 4<<20 {
			return BadAuthRequest("图片须为当前管理员上传的有效图片，单张不超过 4 MB")
		}
	}
	for i := range item.Products {
		product := &item.Products[i]
		if product.ID == "" {
			product.ID = kernel.NewID()
			continue
		}
		if !slices.ContainsFunc(old.Products, func(p SupplyProduct) bool { return p.ID == product.ID }) {
			return BadAuthRequest("商品不属于当前供应商")
		}
	}
	return nil
}

func (s *Service) ChangeSupplier(actor *model.User, change SupplierChange) error {
	if err := s.RequireAdmin(actor); err != nil {
		return err
	}
	items, setting, err := s.suppliers()
	if err != nil {
		return err
	}
	item := change.Supplier
	index := slices.IndexFunc(items, func(p HotelSupplier) bool { return p.ID == item.ID })
	conflict := &AppError{Status: 409, Code: 409, Message: "供应商已被修改，请刷新后重新编辑"}
	var old HotelSupplier
	if item.ID == "" && change.Action == "save" && item.Revision == 0 {
		item.ID = kernel.NewID()
		index = len(items)
		items = append(items, HotelSupplier{})
	} else {
		if index < 0 || items[index].Revision != item.Revision {
			return conflict
		}
		old = items[index]
	}
	switch change.Action {
	case "save":
		if err := validateSupplier(&item); err != nil {
			return err
		}
		if err := s.validateSupplierAssets(actor, old, item); err != nil {
			return err
		}
	case "publish", "hide":
		item = old
		item.Published = change.Action == "publish"
		if item.Published {
			if err := validateSupplier(&item); err != nil {
				return err
			}
		}
	case "delete":
		if old.Published {
			return BadAuthRequest("请先下架供应商")
		}
	default:
		return BadAuthRequest("无效的供应商操作")
	}
	if item.Published {
		for _, p := range item.Products {
			if p.Category == "" {
				continue
			}
			for _, other := range items {
				if other.ID != item.ID && other.Published && slices.ContainsFunc(other.Products, func(product SupplyProduct) bool { return product.Category == p.Category }) {
					return &AppError{Status: 409, Code: 409, Message: "该品类已有上架供应商：" + other.Name}
				}
			}
		}
	}
	item.Revision++
	if change.Action == "delete" {
		items = slices.Delete(items, index, index+1)
	} else {
		items[index] = item
	}
	raw, err := json.Marshal(items)
	if err != nil {
		return err
	}
	if len(raw) > 4<<20 {
		return BadAuthRequest("供应商目录超过容量限制")
	}
	next := &model.SystemSetting{Key: supplierKey, ValueJSON: string(raw), UpdatedBy: actor.ID}
	expected := ""
	if setting != nil {
		expected = setting.ValueJSON
	}
	audit, err := newAdminAuditEvent(actor, "hotel_supplier."+change.Action, "hotel_supplier", item.ID, "更新酒店用品供应商", map[string]any{"revision": item.Revision, "published": item.Published})
	if err != nil {
		return err
	}
	return s.repo.Transaction(func(tx *repository.Repository) error {
		if err := tx.CompareAndSwapSystemSetting(next, expected, setting != nil, conflict); err != nil {
			return err
		}
		return tx.AppendAdminAudit(audit)
	})
}
