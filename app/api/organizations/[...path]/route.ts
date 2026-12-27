import {NextRequest} from "next/server";
import {organizationsBackendUrl} from "@/lib/endpoints";
import {recordRequest} from "@/lib/health-metrics";
import {organizationProxyRoute} from "@/lib/server/organization-routes";
import {integrationProxy} from "@/lib/server/integration-proxy";
export const dynamic = "force-dynamic";
function handle(request: NextRequest) {
  recordRequest("/api/organizations/[...path]");
  const raw = request.nextUrl.pathname.slice("/api/organizations/".length);
  return integrationProxy(request, organizationsBackendUrl(), organizationProxyRoute(raw, request.method), "Organizations");
}
export const GET = handle;
export const POST = handle;
