export function isGuestWorkspacePath(pathname: string) {
    return pathname === "/" || pathname === "/create" || pathname === "/suppliers" || /^\/suppliers\/categories\/[a-z-]+$/.test(pathname);
}
