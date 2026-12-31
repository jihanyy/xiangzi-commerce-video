import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Image, Input, Spin, Tag } from "antd";
import { ArrowLeft, ArrowUpRight, ImageOff, Phone, Search } from "lucide-react";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { WorkspaceEntryLink } from "@/components/auth/auth-login-link";
import { PageHeader, WorkspacePage } from "@/components/layout/workspace-page";
import { EmptyState } from "@/components/ui/product/empty-state";
import { categoryName, supplierImageURL, suppliersKey, supplyDetail, supplyDirectory, type SupplyCard, type SupplierDetail } from "@/services/api/hotel-suppliers";
import { useUserStore } from "@/stores/use-user-store";
import "./suppliers.css";

function Cover({ src }: { src: string }) {
    return <div className="supply-cover">{src ? <img loading="lazy" src={supplierImageURL(src)} alt="" /> : <ImageOff aria-hidden />}</div>;
}
function Directory({ cards, query, onSearch }: { cards: SupplyCard[]; query: string; onSearch: (value: string) => void }) {
    const [input, setInput] = useState(query);
    const term = query.toLowerCase();
    const matches = cards.filter((card) => [card.name, card.group, card.supplierName, ...card.products.flatMap((p) => [p.name, p.series])].some((text) => text.toLowerCase().includes(term)));
    return (
        <>
            <PageHeader title="酒店供应链" description="选择品类查看商品、系列及供货公司。" />
            <form
                className="supply-search"
                role="search"
                onSubmit={(event) => {
                    event.preventDefault();
                    onSearch(input.trim());
                }}
            >
                <Input
                    prefix={<Search size={18} />}
                    aria-label="搜索品类、公司或商品"
                    placeholder="输入品类、公司、系列或商品名称"
                    allowClear
                    value={input}
                    maxLength={120}
                    onChange={(event) => {
                        setInput(event.target.value);
                        if (!event.target.value) onSearch("");
                    }}
                />
                <Button htmlType="submit" type="primary">
                    搜索
                </Button>
            </form>
            <p aria-live="polite" className="supply-count">
                共 {matches.length} 个品类
            </p>
            <section aria-label="供应链品类" className="supply-grid">
                {matches.map((card) => (
                    <Link key={card.key} className="supply-tile" to={`/suppliers/categories/${card.key}${query ? "?q=" + encodeURIComponent(query) : ""}`}>
                        <Cover src={card.cover} />
                        <div className="supply-body">
                            <span>{card.group}</span>
                            <h2>
                                {card.name}
                                <ArrowUpRight size={18} />
                            </h2>
                            <p>{card.supplierName}</p>
                        </div>
                    </Link>
                ))}
            </section>
            {!matches.length && <EmptyState title={query ? "没有找到符合条件的品类" : "暂无上架品类"} action={query ? <Button onClick={() => onSearch("")}>清除搜索</Button> : undefined} />}
        </>
    );
}
function Category({ card, query, signedIn }: { card: SupplyCard; query: string; signedIn: boolean }) {
    const path = `/suppliers/${card.supplierId}?category=${card.key}`;
    const groups = new Map<string, SupplyCard["products"]>();
    for (const product of card.products) {
        const group = groups.get(product.series) || [];
        group.push(product);
        groups.set(product.series, group);
    }
    return (
        <>
            <Link className="supply-back" to={"/suppliers" + (query ? "?q=" + encodeURIComponent(query) : "")}>
                <ArrowLeft size={16} />
                返回酒店供应链
            </Link>
            <PageHeader
                title={card.name}
                description={card.group + " · " + card.supplierName}
                actions={
                    <WorkspaceEntryLink to={path} className="supply-contact-link">
                        {signedIn ? "联系供应商" : "登录联系供应商"}
                    </WorkspaceEntryLink>
                }
            />
            {[...groups].map(([series, products]) => (
                <section key={series} className="supply-series">
                    <h2>{series || "商品"}</h2>
                    <div className="supply-grid">
                        {products.map((product) => (
                            <WorkspaceEntryLink key={product.id} className="supply-tile" to={path + "&product=" + product.id}>
                                <Cover src={product.cover} />
                                <div className="supply-body">
                                    <h3>{product.name}</h3>
                                    <p>
                                        建议售价 <strong>{signedIn ? (product.retailPrice ? "¥" + product.retailPrice : "待补充") : "登录后查看"}</strong> / {product.retailUnit}
                                    </p>
                                </div>
                            </WorkspaceEntryLink>
                        ))}
                    </div>
                </section>
            ))}
        </>
    );
}
function PhoneLink({ phone }: { phone: string }) {
    const [number, extension] = phone.split(/[转#]/);
    return (
        <a className="supply-phone" href={"tel:" + number.replace(/[^\d+]/g, "") + (extension ? ";ext=" + extension.trim() : "")}>
            <Phone size={15} />
            {phone}
        </a>
    );
}
function Detail({ detail, category }: { detail: SupplierDetail; category: string }) {
    const { product } = detail;
    const tags = [categoryName(category), product?.series].filter(Boolean);
    const price = (value: string, unit: string) => (value ? `¥${value} / ${unit}` : "待补充");
    return (
        <>
            <Link className="supply-back" to={"/suppliers/categories/" + category}>
                <ArrowLeft size={16} />
                返回{categoryName(category)}
            </Link>
            <PageHeader
                title={product?.name || detail.name}
                description={product ? detail.name : undefined}
                actions={
                    <aside className="supply-contact">
                        <strong>联系供应商</strong>
                        {detail.contactName && <span>{detail.contactName}</span>}
                        {detail.contactPhone ? <PhoneLink phone={detail.contactPhone} /> : <span>联系方式待补充</span>}
                    </aside>
                }
            />
            <div className="supply-tags">
                {tags.map((tag) => (
                    <Tag key={tag}>{tag}</Tag>
                ))}
            </div>
            {product && (
                <article className="supply-detail">
                    <div className="supply-gallery">
                        <Image.PreviewGroup>{product.images.map((url, index) => url && <Image key={url} src={supplierImageURL(url)} alt={product.name + "图片 " + (index + 1)} />)}</Image.PreviewGroup>
                    </div>
                    <dl>
                        <div>
                            <dt>规格</dt>
                            <dd>{product.spec || "待补充"}</dd>
                        </div>
                        <div>
                            <dt>供货价</dt>
                            <dd className="supply-price">{price(product.supplyPrice, product.supplyUnit)}</dd>
                        </div>
                        <div>
                            <dt>建议售价</dt>
                            <dd>{price(product.retailPrice, product.retailUnit)}</dd>
                        </div>
                        <div>
                            <dt>起订量</dt>
                            <dd>{product.minimum ? product.minimum + " " + product.minimumUnit : "待补充"}</dd>
                        </div>
                    </dl>
                </article>
            )}
            <div className="supply-info">
                {!!detail.terms?.length && (
                    <section>
                        <h2>供货条件</h2>
                        <ul>
                            {detail.terms.map((term) => (
                                <li key={term}>{term}</li>
                            ))}
                        </ul>
                    </section>
                )}
                {detail.partners && (
                    <section>
                        <h2>现有合作酒店</h2>
                        <p>{detail.partners}</p>
                    </section>
                )}
                {detail.notes && (
                    <section>
                        <h2>补充说明</h2>
                        <p>{detail.notes}</p>
                    </section>
                )}
            </div>
        </>
    );
}

export default function SuppliersPage() {
    const { category, supplierId } = useParams();
    const [params, setParams] = useSearchParams();
    const userId = useUserStore((state) => state.user?.id);
    const query = params.get("q") || "";
    const product = params.get("product") || "";
    const selected = params.get("category") || "";
    const directory = useQuery({ queryKey: [...suppliersKey, "directory", userId], queryFn: ({ signal }) => supplyDirectory(!!userId, signal), enabled: !supplierId, staleTime: 0 });
    const detail = useQuery({ queryKey: [...suppliersKey, "detail", userId, supplierId, selected, product], queryFn: ({ signal }) => supplyDetail(supplierId!, selected, product, signal), enabled: !!supplierId && !!userId, staleTime: 0 });
    const current = supplierId ? detail : directory;
    const cards = directory.data?.items || [];
    const card = cards.find((item) => item.key === category);
    return (
        <WorkspacePage>
            <div className="supply-workspace">
                {current.error ? (
                    <Alert type="error" message={current.error.message} action={<Link to="/suppliers">返回供应链</Link>} />
                ) : current.isLoading ? (
                    <Spin />
                ) : supplierId && detail.data ? (
                    <Detail detail={detail.data} category={selected} />
                ) : category ? (
                    card ? (
                        <Category card={card} query={query} signedIn={!!userId} />
                    ) : (
                        <EmptyState title="该品类暂未上架" action={<Link to="/suppliers">返回酒店供应链</Link>} />
                    )
                ) : (
                    <Directory key={query} cards={cards} query={query} onSearch={(value) => setParams(value ? { q: value } : {})} />
                )}
            </div>
        </WorkspacePage>
    );
}
