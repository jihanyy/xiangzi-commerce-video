import { EmptyState } from "@/components/ui/product/empty-state";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, App, Button, Checkbox, Form, Input, InputNumber, Select, Space, Switch, Table, Tabs, Tag, Upload } from "antd";
import { useState } from "react";
import { Link } from "react-router";
import { AdminPageFrame } from "@/pages/admin/components/admin-shell";
import { AdminModal } from "@/pages/admin/ui/overlays";
import { hotelAdminKey, hotelDefaults, hotelEndpoint, hotelKey, starterCover, type HotelAction, type HotelCatalog, type HotelContent, type HotelEntry, type HotelKind } from "@/services/api/hotel-operations";
import { listAdminLogicalModels } from "@/services/api/logical-models";
import { agentEventPayload, getAgentRun } from "@/services/api/agent";
import { useUserStore } from "@/stores/use-user-store";
import { http } from "@/services/api/request";
import { uploadResourceFile } from "@/services/api/resources";
import { resolveWorkbenchResourceURL } from "@/services/api/workbench";

const names = { notice: "平台公告", rule: "AI 规则库", template: "提示词模板", assistant: "助手设置", starter: "快捷卡片", guest: "游客示例" };
const labels = { draft: "保存草稿", publish: "发布", withdraw: "撤回", delete: "删除" };
const styles = [
    { label: "商务", value: "business" },
    { label: "情侣", value: "couple" },
    { label: "时尚", value: "fashion" },
];
const platforms = ["携程", "美团", "飞猪", "抖音"];
const editable = (entry: HotelEntry) => (entry.draft || entry.published)!;

function ResourcePicker({ value = [], onChange, limit, onUpload }: { value?: string[]; onChange?: (ids: string[]) => void; limit: number; onUpload: (busy: boolean) => void }) {
    const { message } = App.useApp();
    const [busy, setBusy] = useState(false);
    return (
        <Space wrap>
            {value.map((id, index) => (
                <Space key={id}>
                    <Button
                        onClick={async () => {
                            const url = await resolveWorkbenchResourceURL(id, "original");
                            if (url) window.open(url, "_blank", "noopener,noreferrer");
                            else message.error("当前账号无法读取此图片");
                        }}
                    >
                        查看图片 {index + 1}
                    </Button>
                    <Button disabled={busy} onClick={() => onChange?.(value.filter((item) => item !== id))}>
                        移除
                    </Button>
                </Space>
            ))}
            {value.length < limit && (
                <Upload
                    accept="image/*"
                    showUploadList={false}
                    disabled={busy}
                    beforeUpload={async (file) => {
                        setBusy(true);
                        onUpload(true);
                        try {
                            const resource = await uploadResourceFile(file, "image", { fileName: file.name });
                            onChange?.([...value, resource.id]);
                        } catch (err) {
                            message.error(err instanceof Error ? err.message : "上传失败");
                        } finally {
                            onUpload(false);
                            setBusy(false);
                        }
                        return false;
                    }}
                >
                    <Button loading={busy}>上传图片</Button>
                </Upload>
            )}
        </Space>
    );
}

function ModelBinding() {
    const models = useQuery({ queryKey: ["admin", "hotel-text-models"], queryFn: listAdminLogicalModels });
    return (
        <Form.Item name="modelId" label="绑定系统文本模型" extra="留空时允许用户选择符合输入要求的系统模型。积分随电商模型报价。">
            <Select showSearch allowClear optionFilterProp="label" placeholder="跟随电商模型目录" loading={models.isLoading} options={models.data?.models.filter((m) => m.capability === "text" && m.enabled).map((m) => ({ label: m.name, value: m.id }))} />
        </Form.Item>
    );
}

function GuestExampleSource() {
    const { message } = App.useApp();
    const form = Form.useFormInstance<HotelContent>();
    const userId = useUserStore((state) => state.user?.id);
    const [loading, setLoading] = useState(false);
    const runs = useQuery({ queryKey: [...hotelAdminKey, "guest-source", userId], queryFn: () => http.get<{ items: { id: string; userId: string; status: string; createdAt: string }[] }>(hotelEndpoint + "/runs", { params: { module: "assistant" } }) });
    const options = runs.data?.items.filter((row) => row.userId === userId && row.status === "succeeded").map((row) => ({ value: row.id, label: new Date(row.createdAt).toLocaleString() + " · " + row.id }));
    async function fill(id: string) {
        setLoading(true);
        try {
            const { run } = await getAgentRun(id);
            const reply = run.events?.findLast((event) => event.type === "assistant_message" && typeof agentEventPayload(event).text === "string");
            const answer = reply && agentEventPayload(reply).text;
            if (run.status !== "completed" || typeof answer !== "string" || !run.userPrompt) throw new Error("该任务没有可用的提问和回复");
            form.setFieldsValue({ prompt: run.userPrompt, answer });
        } catch (err) {
            message.error(err instanceof Error ? err.message : "读取任务失败");
        } finally {
            setLoading(false);
        }
    }
    return (
        <Form.Item label="从我的已完成任务填入" extra="仅提取提问和最后一条回复。请核对内容后再发布。">
            <Select disabled={loading} loading={loading || runs.isLoading} options={options} placeholder="选择最近的助手任务" onChange={fill} notFoundContent="暂无已完成的个人任务" />
        </Form.Item>
    );
}

function ContentFields({ item, tools, onUpload }: { item: HotelContent; tools: string[]; onUpload: (busy: boolean) => void }) {
    const { kind, id } = item;
    const scene = Form.useWatch("scene");
    const cover = Form.useWatch("cover");
    const form = Form.useFormInstance<HotelContent>();
    const rule = kind === "rule";
    const fixed = kind === "assistant" || kind === "guest" || kind === "template";
    return (
        <>
            <div className="grid grid-cols-2 gap-x-4">
                <Form.Item name="title" label={kind === "template" ? "模板名称" : "标题"} rules={[{ required: true, whitespace: true }]}>
                    <Input maxLength={100} />
                </Form.Item>
                {fixed ? (
                    <Form.Item name="enabled" label="启用" valuePropName="checked">
                        <Switch />
                    </Form.Item>
                ) : (
                    <Form.Item name="order" label="排序（从小到大）">
                        <InputNumber min={0} max={99999} precision={0} />
                    </Form.Item>
                )}
            </div>
            {kind === "assistant" && (
                <>
                    <Form.Item name="prompt" label="助手补充指引">
                        <Input.TextArea rows={5} />
                    </Form.Item>
                    <div className="grid grid-cols-3 gap-x-3">
                        <Form.Item name="maxSteps" label="每轮最多步数">
                            <InputNumber min={0} max={9999} precision={0} />
                        </Form.Item>
                        <Form.Item name="maxTasks" label="每轮最多生成任务">
                            <InputNumber min={0} max={100} precision={0} />
                        </Form.Item>
                        <Form.Item name="maxSkills" label="最多固定技能">
                            <InputNumber min={0} max={10} precision={0} />
                        </Form.Item>
                        <Form.Item name="maxTools" label="最多工具调用">
                            <InputNumber min={0} max={1000} precision={0} />
                        </Form.Item>
                        <Form.Item name="maxMinutes" label="超时时间（分钟）">
                            <InputNumber min={0} max={1440} precision={0} />
                        </Form.Item>
                        <Form.Item name="maxImages" label="最多生图张数" extra="留空沿用原设置，填 0 禁止生图">
                            <InputNumber min={0} max={100} precision={0} />
                        </Form.Item>
                    </div>
                    <Form.Item name="maxSearches" label="每轮 Exa 联网检索次数" extra="留空沿用现有配置，填 0 禁用内置 Exa 检索。连接与密钥在 MCP 管理中维护。">
                        <InputNumber min={0} max={100} precision={0} />
                    </Form.Item>
                    <Form.Item name="disabledTools" label="停用工具" extra="步数、生成任务、技能、工具和超时时间填 0 时沿用现有上限。">
                        <Select mode="multiple" allowClear options={tools.map((value) => ({ value, label: value }))} />
                    </Form.Item>
                </>
            )}
            {kind === "starter" && (
                <>
                    <Form.Item name="description" label="卡片说明">
                        <Input maxLength={200} />
                    </Form.Item>
                    <Form.Item name="channel" label="关联推广技能">
                        <Select allowClear placeholder="普通提问" options={["朋友圈", "小红书"].map((value) => ({ value }))} />
                    </Form.Item>
                    <Form.Item label="卡片配图">
                        <Space direction="vertical" className="w-full">
                            <Form.Item name="cover" noStyle>
                                <Select allowClear placeholder="选择内置图片" className="w-full" options={hotelDefaults.filter((row) => row.cover).map((row) => ({ label: row.title, value: row.cover }))} />
                            </Form.Item>
                            {cover && hotelDefaults.some((row) => row.cover === cover) && <img className="h-24 rounded-lg object-cover" src={starterCover(cover)} alt="卡片配图" />}
                            <ResourcePicker limit={1} value={cover && !hotelDefaults.some((row) => row.cover === cover) ? [cover] : []} onChange={(ids) => form.setFieldValue("cover", ids[0])} onUpload={onUpload} />
                        </Space>
                    </Form.Item>
                    <Form.Item name="prompt" label="点击后预填">
                        <Input.TextArea rows={4} />
                    </Form.Item>
                </>
            )}
            {kind === "guest" && (
                <>
                    <GuestExampleSource />
                    <Form.Item name="prompt" label="示例用户提问">
                        <Input.TextArea rows={2} />
                    </Form.Item>
                    <Form.Item name="description" label="任务目标">
                        <Input />
                    </Form.Item>
                    <Form.Item name="steps" label="执行步骤（每行一条，最多 8 条）">
                        <Input.TextArea rows={4} />
                    </Form.Item>
                    <Form.Item name="answer" label="助手示范回复">
                        <Input.TextArea rows={6} />
                    </Form.Item>
                    <Form.Item name="proposalTitle" label="配图建议卡标题">
                        <Input maxLength={120} />
                    </Form.Item>
                    <Form.Item name="proposalDescription" label="配图建议卡说明">
                        <Input.TextArea maxLength={600} rows={3} />
                    </Form.Item>
                </>
            )}
            {kind === "template" && (
                <>
                    <Form.Item name="description" label="功能描述">
                        <Input.TextArea rows={2} />
                    </Form.Item>
                    <ModelBinding />
                    {id === "listing" && (
                        <Form.Item name="styles" label="开放长图风格">
                            <Checkbox.Group options={styles} />
                        </Form.Item>
                    )}
                    <Form.Item name="prompt" label="模板提示词" extra="用户输入和返回格式由电商站自动追加。">
                        <Input.TextArea rows={12} />
                    </Form.Item>
                </>
            )}
            {rule && (
                <div className="grid grid-cols-2 gap-x-4">
                    <Form.Item name="scene" label="业务">
                        <Select
                            options={[
                                { value: "review", label: "差评申诉" },
                                { value: "incident", label: "异常行为报备" },
                            ]}
                        />
                    </Form.Item>
                    <Form.Item name="platform" label="平台">
                        <Select options={platforms.map((value, index) => ({ value, disabled: scene === "incident" && index > 1 }))} />
                    </Form.Item>
                </div>
            )}
            {(kind === "notice" || rule) && (
                <>
                    {kind === "notice" && (
                        <Form.Item name="description" label="公告正文">
                            <Input.TextArea rows={4} />
                        </Form.Item>
                    )}
                    <Form.Item name="link" label={rule ? "来源链接" : "详情链接"}>
                        <Input placeholder="https://" />
                    </Form.Item>
                    <div className="flex flex-wrap gap-x-4">
                        {rule && (
                            <Form.Item name="publishedOn" label="发布日期">
                                <Input type="date" />
                            </Form.Item>
                        )}
                        <Form.Item name="starts" label="生效日期">
                            <Input type="date" />
                        </Form.Item>
                        <Form.Item name="ends" label="失效日期（含当日）">
                            <Input type="date" />
                        </Form.Item>
                    </div>
                </>
            )}
            {rule && (
                <>
                    <Form.Item name="screenshots" label="规则截图（最多 3 张）">
                        <ResourcePicker limit={3} onUpload={onUpload} />
                    </Form.Item>
                    {scene === "incident" && (
                        <Form.Item name="categories" label="平台报备分类（每行一项）">
                            <Input.TextArea rows={3} />
                        </Form.Item>
                    )}
                    <Form.Item name="prompt" label="规则原文与分类条件">
                        <Input.TextArea rows={7} />
                    </Form.Item>
                    <Form.Item name="cases" label="参考案例（编号、分类、场景、分析要点和待准备材料）">
                        <Input.TextArea rows={4} />
                    </Form.Item>
                </>
            )}
        </>
    );
}

function Runs({ module }: { module: "ota" | "assistant" }) {
    const [exportsOnly, setExportsOnly] = useState(false);
    const exports = useQuery({
        queryKey: [...hotelAdminKey, "exports"],
        enabled: exportsOnly,
        queryFn: () => http.get<{ items: { id: string; createdAt: string; style: string; format: string; bytes: number; height: number }[] }>(hotelEndpoint + "/exports"),
    });
    const runs = useQuery({ queryKey: [...hotelAdminKey, "runs", module], queryFn: () => http.get<{ items: { id: string; userId: string; status: string; model: string; createdAt: string }[] }>(hotelEndpoint + "/runs", { params: { module } }) });
    return (
        <div className="space-y-3">
            {module === "ota" && (
                <Space>
                    <Button type={exportsOnly ? "default" : "primary"} onClick={() => setExportsOnly(false)}>
                        AI 任务
                    </Button>
                    <Button type={exportsOnly ? "primary" : "default"} onClick={() => setExportsOnly(true)}>
                        长图导出
                    </Button>
                </Space>
            )}
            {exportsOnly ? (
                <>
                    <Button loading={exports.isFetching} onClick={() => void exports.refetch()}>
                        刷新最近 50 条导出记录
                    </Button>
                    {exports.error && <Alert type="error" message={exports.error.message} />}
                    <Table
                        rowKey="id"
                        size="small"
                        loading={exports.isLoading}
                        dataSource={exports.data?.items}
                        columns={[
                            { title: "时间", dataIndex: "createdAt", render: (date: string) => new Date(date).toLocaleString() },
                            { title: "记录编号", dataIndex: "id" },
                            { title: "风格", dataIndex: "style", render: (key: string) => styles.find((item) => item.value === key)?.label },
                            { title: "格式", dataIndex: "format" },
                            { title: "尺寸", dataIndex: "height", render: (value: number) => "1000 × " + value },
                            { title: "大小", dataIndex: "bytes", render: (value: number) => (value / 1024).toFixed(1) + " KB" },
                        ]}
                    />
                </>
            ) : (
                <>
                    <Button loading={runs.isFetching} onClick={() => void runs.refetch()}>
                        刷新最近 50 条任务
                    </Button>
                    {runs.error && <Alert type="error" message={runs.error.message} />}
                    <Table
                        rowKey="id"
                        size="small"
                        loading={runs.isLoading}
                        dataSource={runs.data?.items}
                        columns={[
                            { title: "时间", dataIndex: "createdAt", render: (date: string) => new Date(date).toLocaleString() },
                            { title: "任务编号", dataIndex: "id" },
                            { title: "用户", dataIndex: "userId" },
                            { title: "模型", dataIndex: "model" },
                            { title: "状态", dataIndex: "status" },
                        ]}
                        scroll={{ x: 850 }}
                    />
                </>
            )}
        </div>
    );
}

export default function HotelOperationsPage() {
    const { message, modal } = App.useApp();
    const client = useQueryClient();
    const admin = useQuery({ queryKey: hotelAdminKey, queryFn: () => http.get<{ catalog: HotelCatalog; tools: string[] }>(hotelEndpoint), retry: false });
    const [module, setModule] = useState("ota");
    const [kind, setKind] = useState<HotelKind | "runs" | "layouts">("notice");
    const [editor, setEditor] = useState<{ item: HotelContent; revision: number }>();
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [query, setQuery] = useState("");
    const [form] = Form.useForm<HotelContent>();
    const catalog = admin.data?.catalog;
    const entries = catalog?.entries.filter((entry) => editable(entry).kind === kind).sort((a, b) => editable(a).order - editable(b).order) || [];
    const visible = entries.filter((entry) => [editable(entry).title, editable(entry).platform, editable(entry).description].join(" ").includes(query.trim()));
    const busy = saving || uploading;
    const open = (item: HotelContent) => {
        if (!catalog) return;
        form.resetFields();
        setEditor({ item, revision: catalog.revision });
    };
    async function submit(action: HotelAction, content: HotelContent, revision: number) {
        if (busy) return;
        setSaving(true);
        try {
            const result = await http.post<{ catalog: HotelCatalog }>(hotelEndpoint, { action, content, revision });
            client.setQueryData(hotelAdminKey, { ...admin.data, catalog: result.catalog });
            await client.invalidateQueries({ queryKey: hotelKey });
            setEditor(undefined);
            message.success(labels[action] + "成功");
        } catch (err) {
            message.error(err instanceof Error ? err.message : "保存失败");
        } finally {
            setSaving(false);
        }
    }
    const confirm = (action: HotelAction, entry: HotelEntry) => {
        if (!catalog) return;
        modal.confirm({
            title: labels[action] + "「" + editable(entry).title + "」？",
            content: action === "delete" ? "草稿和已发布内容将一起删除。" : "已发布内容会从前台移除，保留草稿。",
            okText: labels[action],
            okButtonProps: { danger: action === "delete" },
            cancelText: "取消",
            onOk: () => submit(action, editable(entry), catalog.revision),
        });
    };
    const save = async (action: "draft" | "publish") => {
        if (!editor) return;
        const values = await form.validateFields().catch(() => undefined);
        if (!values) return;
        await submit(action, { ...editor.item, ...values }, editor.revision);
    };
    const sections = module === "ota" ? ["notice", "rule", "template", "layouts", "runs"] : ["assistant", "starter", "guest", "runs"];
    const canCreate = kind === "notice" || kind === "rule" || kind === "starter";
    return (
        <AdminPageFrame
            title="酒店运营"
            scroll
            actions={
                <Button loading={admin.isFetching} onClick={() => void admin.refetch()}>
                    刷新
                </Button>
            }
        >
            <Tabs
                activeKey={module}
                onChange={(value) => {
                    setModule(value);
                    setKind(value === "ota" ? "notice" : "assistant");
                    setQuery("");
                }}
                items={[
                    { key: "ota", label: "OTA 运营" },
                    { key: "assistant", label: "智能助手" },
                    { key: "visual", label: "视图工厂" },
                ]}
            />
            {module === "visual" ? (
                <Space wrap>
                    <Link to="/admin/workbench-tools?scope=hotel">管理酒店、餐饮、活动营销模板</Link>
                    <Link to="/admin/workbench-tools?scope=hotel&kind=video">管理酒店视频模板</Link>
                    <Link to="/admin/models">模型与积分</Link>
                </Space>
            ) : (
                <>
                    {module === "assistant" && (
                        <Space wrap className="mb-3">
                            <Link to="/admin/skills">技能管理</Link>
                            <Link to="/admin/mcp">联网搜索与 MCP</Link>
                            <Link to="/admin/feedbacks">用户反馈</Link>
                            <Link to="/admin/settings/runtime-policy">并发与资源策略</Link>
                        </Space>
                    )}
                    <Tabs
                        activeKey={kind}
                        onChange={(value) => {
                            setKind(value as HotelKind | "runs" | "layouts");
                            setQuery("");
                        }}
                        items={sections.map((key) => ({ key, label: key === "runs" ? "运行记录" : key === "layouts" ? "排版规格" : names[key as HotelKind] }))}
                    />
                    {kind === "layouts" ? (
                        <div className="space-y-3">
                            <p>固定宽度 1000 px，最大高度 9000 px。封面 1 张，概览 3 张，六个内容板块各 3 张，合计最多 22 张。</p>
                            <Space wrap>
                                {styles.map((style) => (
                                    <Tag key={style.value}>
                                        {style.label} · {catalog?.entries.find((entry) => entry.id === "listing")?.published?.styles?.includes(style.value) ? "开放" : "停用"}
                                    </Tag>
                                ))}
                            </Space>
                            <Button
                                onClick={() => {
                                    const entry = catalog?.entries.find((row) => row.id === "listing");
                                    if (entry) {
                                        setKind("template");
                                        open(editable(entry));
                                    }
                                }}
                            >
                                调整开放风格
                            </Button>
                        </div>
                    ) : kind === "runs" ? (
                        <Runs key={module} module={module === "ota" ? "ota" : "assistant"} />
                    ) : (
                        <>
                            {admin.error && <Alert type="error" message={admin.error.message} />}
                            <div className="mb-4 flex flex-wrap justify-between gap-3">
                                <Input.Search className="max-w-xs" placeholder="搜索标题、平台或说明" allowClear value={query} onChange={(event) => setQuery(event.target.value)} />
                                {canCreate && (
                                    <Button type="primary" disabled={!catalog} onClick={() => open({ kind, title: "", id: "", enabled: true, order: entries.length, ...(kind === "rule" ? { platform: "携程", scene: "review" } : {}) })}>
                                        新增{names[kind as HotelKind]}
                                    </Button>
                                )}
                            </div>
                            <Table
                                rowKey="id"
                                loading={admin.isLoading}
                                dataSource={visible}
                                scroll={{ x: 800 }}
                                locale={{ emptyText: <EmptyState title="暂无内容" /> }}
                                columns={[
                                    {
                                        title: "标题",
                                        render: (_, entry) => (
                                            <div>
                                                <strong>{editable(entry).title}</strong>
                                                <div className="text-xs text-muted-foreground">
                                                    {editable(entry).platform} {editable(entry).scene === "incident" ? "异常行为报备" : editable(entry).scene === "review" ? "差评申诉" : editable(entry).description?.slice(0, 60)}
                                                </div>
                                            </div>
                                        ),
                                    },
                                    {
                                        title: "状态",
                                        width: 170,
                                        render: (_, entry) => (
                                            <>
                                                {entry.published && <Tag color={entry.published.enabled ? "green" : "default"}>{entry.published.enabled ? "已发布" : "已停用"}</Tag>}
                                                {entry.draft && <Tag color="orange">草稿</Tag>}
                                            </>
                                        ),
                                    },
                                    { title: "更新日期", width: 180, render: (_, entry) => (entry.updatedAt ? new Date(entry.updatedAt).toLocaleString() : "内置") },
                                    {
                                        title: "操作",
                                        width: 225,
                                        render: (_, entry) => (
                                            <Space>
                                                <Button size="small" onClick={() => open(editable(entry))}>
                                                    编辑
                                                </Button>
                                                {canCreate && entry.published && (
                                                    <Button size="small" onClick={() => confirm("withdraw", entry)}>
                                                        撤回
                                                    </Button>
                                                )}
                                                {canCreate && (
                                                    <Button size="small" danger onClick={() => confirm("delete", entry)}>
                                                        删除
                                                    </Button>
                                                )}
                                            </Space>
                                        ),
                                    },
                                ]}
                            />
                        </>
                    )}
                </>
            )}
            <AdminModal
                title={editor?.item.id ? "编辑" + names[kind as HotelKind] : "新增" + names[kind as HotelKind]}
                open={!!editor}
                width={720}
                onCancel={() => !busy && setEditor(undefined)}
                closable={!busy}
                maskClosable={!busy}
                footer={
                    <Space>
                        <Button disabled={busy} onClick={() => setEditor(undefined)}>
                            取消
                        </Button>
                        <Button disabled={busy} onClick={() => void save("draft")}>
                            保存草稿
                        </Button>
                        <Button type="primary" disabled={busy} loading={saving} onClick={() => void save("publish")}>
                            发布
                        </Button>
                    </Space>
                }
            >
                {editor && (
                    <Form form={form} layout="vertical" disabled={busy} initialValues={editor.item} preserve={false}>
                        <ContentFields item={editor.item} tools={admin.data?.tools || []} onUpload={setUploading} />
                    </Form>
                )}
            </AdminModal>
        </AdminPageFrame>
    );
}
