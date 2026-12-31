import options from "../../../../backend/internal/app/hotel_supply_options.json";
import { http } from "./request";
import { resolveResourceAccessURL } from "./resources";

export const supplyOptions = options;
export const suppliersKey = ["hotel-suppliers"];
export const adminSuppliersKey = ["admin", "hotel-suppliers"];
export const suppliersEndpoint = "/admin/hotel-suppliers";
export const categoryName = (key: string) => options.categories.find((item) => item.key === key)?.name || key;
export const supplierImageURL = (url: string) => (url.startsWith("/hotel-suppliers/") ? url : resolveResourceAccessURL(url));
export type Product = {
    id: string;
    category: string;
    series: string;
    name: string;
    spec: string;
    supplyPrice: string;
    supplyUnit: string;
    retailPrice: string;
    retailUnit: string;
    minimum: string;
    minimumUnit: string;
    images: string[];
};
export type Supplier = {
    id: string;
    revision: number;
    published: boolean;
    name: string;
    contactName: string;
    contactPhone: string;
    categories: string[];
    terms: string[];
    partners: string;
    notes: string;
    covers: Record<string, string>;
    products: Product[];
};
export type SupplyCard = {
    key: string;
    name: string;
    group: string;
    supplierName: string;
    supplierId: string;
    cover: string;
    products: (Pick<Product, "id" | "name" | "series" | "retailUnit"> & { cover: string; retailPrice?: string })[];
};
export type SupplierDetail = Pick<Supplier, "name" | "contactName" | "contactPhone" | "terms" | "partners" | "notes"> & { product?: Product };
export type AdminCatalog = { items: Supplier[]; images: Record<string, string> };

export function supplyDirectory(signedIn: boolean, signal: AbortSignal) {
    return http.get<{ items: SupplyCard[] }>(signedIn ? "/hotel-suppliers" : "/public/hotel-suppliers", { signal });
}

export function supplyDetail(id: string, category: string, product: string, signal: AbortSignal) {
    return http.get<SupplierDetail>("/hotel-suppliers/" + encodeURIComponent(id), { params: { category, product }, signal });
}
export function editSupplier(action: "save" | "publish" | "hide" | "delete", supplier: Supplier) {
    return http.post<{ ok: boolean }>(suppliersEndpoint, { action, supplier });
}
