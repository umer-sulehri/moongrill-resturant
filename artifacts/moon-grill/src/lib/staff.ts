import { useQuery } from "@tanstack/react-query";
import { erpApi } from "@/lib/erp-api";

/** The signed-in staff member. The server checks every action again; this only decides what to show. */
export function useStaff() {
  const { data } = useQuery({ queryKey: ["auth", "me"], queryFn: erpApi.authMe });
  const user = data?.authenticated ? data.user : null;
  return {
    user,
    isSuperAdmin: Boolean(user?.canAccessAllBranches),
    can: (...perms: string[]) => Boolean(user && (user.canAccessAllBranches || perms.some((p) => user.permissions.includes(p)))),
  };
}
