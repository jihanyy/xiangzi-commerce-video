import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, App, AutoComplete, Button, Form, Input, Select, Space, Switch, Table, Tag, Upload } from "antd";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { AdminPageFrame } from "@/pages/admin/components/admin-shell";
import { AdminModal } from "@/pages/admin/ui/overlays";
import { adminSuppliersKey, categoryName, supplierImageURL, editSupplier, suppliersEndpoint, suppliersKey, supplyOptions, type AdminCatalog, type Product, type Supplier } from "@/services/api/hotel-suppliers";
import { http } from "@/services/api/request";
import { uploadResourceFile } from "@/services/api/resources";
import { resolveWorkbenchResourceURL } from "@/services/api/workbench";
import { importSupplierWorkbook } from "./workbook";

const emptyProduct = (): Product => ({ id: "", name: "", spec: "", category: "", series: "", retailPrice: "", retailUnit: "", supplyPrice: "", supplyUnit: "", minimum: "", minimumUnit: "", images: [] });
const newSupplier = (): Supplier => ({ id: "", revision: 0, published: false, name: "", contactName: "", contactPhone: "", categories: [], terms: [], partners: "", notes: "", covers: {}, products: [emptyProduct()] });
const required = [{ required: true, whitespace: true, message: "请填写内容" }];
const prices = [...required, { pattern: /^\d{1,10}(?:\.\d{1,2})?$/, message: "价格最多两位小数" }];
const units = supplyOptions.units.map((value) => ({ value }));
const categoryOptions = supplyOptions.categories.map((item) => ({ value: item.key, label: item.name }));
const tagOptions = supplyOptions.categories.map((item) => ({ value: item.name }));
const labels = { publish: "上架", hide: "下架", delete: "删除", save: "保存" };

function Photos({ value = [], onChange, images, upload, limit, label }: { value?: string[]; onChange?: (value: string[]) => void; images: Record<string, string>; upload: (file: File) => Promise<string>; limit: number; label: string }) {
    const { message } = App.useApp();
    const [busy, setBusy] = useState(false);
    return (
        <Space wrap>
            {value.map((id, index) => (
                <div key={id} className="flex flex-col items-center gap-1">
                    {images[id] ? <img src={supplierImageURL(images[id])} alt={label + "图片 " + (index + 1)} className="size-20 rounded-lg object-cover" /> : <span>图片不可用</span>}
                    <Button disabled={busy} size="small" onClick={() => onChange?.(value.filter((item) => item !== id))}>
                        移除
                    </Button>
                </div>
            ))}
            {value.length < limit && (
                <Upload
                    accept="image/jpeg,image/png,image/webp"
                    showUploadList={false}
                    disabled={busy}
                    beforeUpload={async (file) => {
                        setBusy(true);
                        try {
                            onChange?.([...value, await upload(file)]);
                        } catch (err) {
                            message.error(err instanceof Error ? err.message : "上传失败");
                        } finally {
                            setBusy(false);
                        }
                        return false;
                    }}
                >
                    <Button loading={busy} aria-label={"上传" + label}>
                        上传图片
                    </Button>
                </Upload>
            )}
        </Space>
    );
}

function SupplierEditor({ supplier, images, onClose, onSave }: { supplier: Supplier; images: Record<string, string>; onClose: () => void; onSave: (item: Supplier) => Promise<void> }) {
    const { message } = App.useApp();
    const [form] = Form.useForm<Supplier>();
    const [previews, setPreviews] = useState(images);
    const [busy, setBusy] = useState(false);
    const [importing, setImporting] = useState(false);
    const input = useRef<HTMLInputElement>(null);
    const products: Product[] = Form.useWatch("products", form) || supplier.products;
    const used = supplyOptions.categories.filter((c) => products.some((p) => p?.category === c.key));
    async function upload(file: File) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 4 * 1024 * 1024) throw new Error("请选择 4 MB 以内的 JPG、PNG 或 WebP 图片");
        setBusy(true);
        try {
            const resource = await uploadResourceFile(file, "image", { fileName: file.name });
            const url = await resolveWorkbenchResourceURL(resource.id);
            if (url) setPreviews((current) => ({ ...current, [resource.id]: url }));
            return resource.id;
        } finally {
            setBusy(false);
        }
    }
    async function importFile(file: File) {
        setImporting(true);
        try {
            const result = await importSupplierWorkbook(file, form.getFieldsValue(true), upload);
            form.setFieldsValue(result.supplier);
            message.success("已回填 " + result.count + " 款商品，请检查后保存");
        } catch (error) {
            message.error(error instanceof Error ? error.message : "导入失败");
        } finally {
            setImporting(false);
        }
    }
    async function save() {
        const values = await form.validateFields().catch(() => undefined);
        if (!values) return;
        const covers = Object.fromEntries(used.flatMap((c) => (values.covers?.[c.key] ? [[c.key, values.covers[c.key]]] : [])));
        setBusy(true);
        try {
            await onSave({ ...supplier, ...values, covers });
        } finally {
            setBusy(false);
        }
    }
    const disabled = busy || importing;
    return (
        <AdminModal
            open
            title={supplier.id ? "编辑供应商" : "新增供应商"}
            width={940}
            onCancel={onClose}
            onOk={() => void save()}
            okText="保存"
            confirmLoading={busy}
            okButtonProps={{ disabled }}
            cancelButtonProps={{ disabled }}
            closable={!disabled}
            maskClosable={!disabled}
            keyboard={!disabled}
        >
            <Space wrap className="mb-4">
                <Button href="/hotel-suppliers/template.xlsx" download="hotel-supply-template.xlsx">
                    下载 Excel 模板
                </Button>
                <Button disabled={disabled} loading={importing} onClick={() => input.current?.click()}>
                    导入 Excel
                </Button>
                <input
                    hidden
                    ref={input}
                    type="file"
                    accept=".xlsx"
                    aria-label="选择供应商 Excel 文件"
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (file) void importFile(file);
                    }}
                />
            </Space>
            <Form form={form} initialValues={supplier} layout="vertical" disabled={disabled}>
                <Form.Item name="published" label="前台展示状态" valuePropName="checked">
                    <Switch checkedChildren="上架" unCheckedChildren="下架" />
                </Form.Item>
                <Form.Item name="name" label="公司／品牌名称" rules={required}>
                    <Input maxLength={120} />
                </Form.Item>
                <div className="grid gap-x-4 sm:grid-cols-2">
                    <Form.Item name="contactName" label="联系人" rules={required}>
                        <Input maxLength={60} />
                    </Form.Item>
                    <Form.Item name="contactPhone" label="联系电话" rules={required}>
                        <Input maxLength={40} />
                    </Form.Item>
                    <Form.Item name="categories" label="主营品类" extra="留空时按商品展示品类自动填写">
                        <Select mode="tags" options={tagOptions} />
                    </Form.Item>
                    <Form.Item name="terms" label="供货条件">
                        <Select mode="tags" options={supplyOptions.terms.map((value) => ({ value }))} />
                    </Form.Item>
                    <Form.Item name="partners" label="现有合作酒店">
                        <Input.TextArea rows={2} maxLength={1000} />
                    </Form.Item>
                    <Form.Item name="notes" label="补充说明">
                        <Input.TextArea rows={2} maxLength={2000} />
                    </Form.Item>
                </div>
                {used.length > 0 && (
                    <section>
                        <h3 className="mb-3 font-semibold">品类封面</h3>
                        <div className="grid gap-x-4 sm:grid-cols-3">
                            {used.map((c) => (
                                <Form.Item key={c.key} label={c.name} name={["covers", c.key]} getValueProps={(value?: string) => ({ value: value ? [value] : [] })} getValueFromEvent={(value: string[]) => value[0]}>
                                    <Photos images={previews} upload={upload} limit={1} label={c.name + "封面"} />
                                </Form.Item>
                            ))}
                        </div>
                    </section>
                )}
                <h3 className="mb-3 font-semibold">主推产品</h3>
                <Form.List name="products">
                    {(fields, { add, remove }) => (
                        <>
                            {fields.map(({ name, key }) => (
                                <section key={key} className="mb-4 rounded-xl border p-4">
                                    <div className="mb-3 flex justify-between">
                                        <strong>商品 {name + 1}</strong>
                                        <Button disabled={fields.length === 1} danger size="small" onClick={() => remove(name)}>
                                            移除商品
                                        </Button>
                                    </div>
                                    <Form.Item name={[name, "id"]} hidden>
                                        <Input />
                                    </Form.Item>
                                    <div className="grid gap-x-4 sm:grid-cols-2">
                                        <Form.Item name={[name, "category"]} label="展示品类">
                                            <Select allowClear options={categoryOptions} placeholder="未分类商品不展示" />
                                        </Form.Item>
                                        <Form.Item name={[name, "series"]} label="系列名称">
                                            <Input maxLength={120} />
                                        </Form.Item>
                                        <Form.Item name={[name, "name"]} label="品名" rules={required}>
                                            <Input maxLength={120} />
                                        </Form.Item>
                                        <Form.Item name={[name, "spec"]} label="规格" rules={required}>
                                            <Input maxLength={160} />
                                        </Form.Item>
                                    </div>
                                    <div className="grid gap-x-4 sm:grid-cols-3">
                                        {(
                                            [
                                                ["supplyPrice", "supplyUnit", "供货价"],
                                                ["retailPrice", "retailUnit", "建议售价"],
                                                ["minimum", "minimumUnit", "起订量"],
                                            ] as const
                                        ).map(([amount, unit, title]) => (
                                            <div key={amount} className="grid grid-cols-2 gap-x-2">
                                                <Form.Item
                                                    name={[name, amount]}
                                                    label={title}
                                                    rules={
                                                        amount === "minimum"
                                                            ? [
                                                                  ...required,
                                                                  { pattern: /^\d{1,9}(?:\.\d{1,3})?$/, message: "最多三位小数" },
                                                                  { validator: (_, value) => (Number(value) > 0 ? Promise.resolve() : Promise.reject(new Error("起订量须大于零"))) },
                                                              ]
                                                            : prices
                                                    }
                                                >
                                                    <Input inputMode="decimal" />
                                                </Form.Item>
                                                <Form.Item name={[name, unit]} label={title + "单位"} rules={required}>
                                                    <AutoComplete options={units} maxLength={24} />
                                                </Form.Item>
                                            </div>
                                        ))}
                                    </div>
                                    <Form.Item name={[name, "images"]} label="产品图片" rules={[{ type: "array", required: true, min: 1, message: "请上传至少一张图片" }]} extra="最多 3 张，首张作为封面">
                                        <Photos images={previews} upload={upload} limit={3} label={"产品 " + (name + 1)} />
                                    </Form.Item>
                                </section>
                            ))}
                            <Button type="dashed" block onClick={() => add(emptyProduct())}>
                                添加商品
                            </Button>
                        </>
                    )}
                </Form.List>
            </Form>
        </AdminModal>
    );
}

export default function HotelSuppliersPage() {
    const { message, modal } = App.useApp();
    const client = useQueryClient();
    const [editor, setEditor] = useState<Supplier>();
    const [status, setStatus] = useState("all");
    const [search, setSearch] = useState("");
    const [saving, setSaving] = useState(false);
    const query = useQuery({ queryKey: adminSuppliersKey, queryFn: ({ signal }) => http.get<AdminCatalog>(suppliersEndpoint, { signal }), staleTime: 0 });
    const rows = (query.data?.items || [])
        .filter((item) => status === "all" || (status === "published") === item.published)
        .filter((item) => [item.name, ...item.categories, ...item.products.flatMap((p) => [categoryName(p.category), p.name, p.series])].some((text) => text.toLowerCase().includes(search.trim().toLowerCase())));
    async function change(action: keyof typeof labels, item: Supplier) {
        setSaving(true);
        try {
            await editSupplier(action, item);
            setEditor(undefined);
            await Promise.all([client.invalidateQueries({ queryKey: adminSuppliersKey }), client.invalidateQueries({ queryKey: suppliersKey })]);
            message.success(labels[action] + "成功");
        } catch (error) {
            message.error(error instanceof Error ? error.message : "操作失败");
        } finally {
            setSaving(false);
        }
    }
    return (
        <AdminPageFrame
            title="酒店用品供应商"
            description="上架后，已分类的商品会显示在酒店供应链。每个品类同时只允许一家供应商上架。"
            scroll
            actions={
                <Space>
                    <Link to="/suppliers">查看前台</Link>
                    <Button type="primary" disabled={!query.data || saving} onClick={() => setEditor(newSupplier())}>
                        新增供应商
                    </Button>
                </Space>
            }
        >
            <div className="mb-4 flex flex-wrap gap-3">
                <Input.Search aria-label="搜索供应商" placeholder="搜索公司、品类或产品" allowClear className="max-w-xs" onSearch={setSearch} />
                <Select
                    aria-label="展示状态"
                    value={status}
                    onChange={setStatus}
                    options={[
                        { value: "all", label: "全部状态" },
                        { value: "published", label: "已上架" },
                        { value: "hidden", label: "未上架" },
                    ]}
                />
                <Button loading={query.isFetching} onClick={() => void query.refetch()}>
                    刷新
                </Button>
            </div>
            {query.error && <Alert type="error" message={query.error.message} />}
            <Table
                rowKey="id"
                loading={query.isLoading}
                pagination={{ pageSize: 12, showSizeChanger: false }}
                dataSource={rows}
                scroll={{ x: 760 }}
                columns={[
                    { title: "公司／品牌", dataIndex: "name" },
                    { title: "主营品类", render: (_, row) => row.categories.join("、") || [...new Set(row.products.map((p) => categoryName(p.category)))].join("、") },
                    { title: "产品数", width: 90, render: (_, row) => row.products.length },
                    {
                        title: "状态",
                        width: 170,
                        render: (_, row) => (
                            <>
                                <Tag color={row.published ? "green" : "default"}>{row.published ? "已上架" : "未上架"}</Tag>
                                {!row.contactPhone && <Tag color="orange">待补资料</Tag>}
                            </>
                        ),
                    },
                    {
                        title: "操作",
                        width: 210,
                        render: (_, row) => (
                            <Space>
                                <Button disabled={saving} size="small" onClick={() => setEditor(row)}>
                                    编辑
                                </Button>
                                <Button disabled={saving} size="small" onClick={() => void change(row.published ? "hide" : "publish", row)}>
                                    {row.published ? "下架" : "上架"}
                                </Button>
                                {!row.published && (
                                    <Button
                                        size="small"
                                        danger
                                        disabled={saving}
                                        onClick={() => modal.confirm({ title: "删除「" + row.name + "」？", content: "供应商和所属商品将一并删除。", okText: "删除", cancelText: "取消", okButtonProps: { danger: true }, onOk: () => change("delete", row) })}
                                    >
                                        删除
                                    </Button>
                                )}
                            </Space>
                        ),
                    },
                ]}
            />
            {editor && <SupplierEditor supplier={editor} images={query.data?.images || {}} onClose={() => setEditor(undefined)} onSave={(item) => change("save", item)} />}
        </AdminPageFrame>
    );
}
