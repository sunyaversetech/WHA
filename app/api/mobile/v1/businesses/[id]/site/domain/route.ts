import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { DomainProblem, checkDomain, connectDomain, removeDomain, siteView } from "@/server/lib/siteAdmin";
import { cleanCustomDomain } from "@/server/lib/siteHost";
import { DomainsNotConfigured, VercelApiError, domainsConfigured } from "@/server/lib/vercelDomains";

type Props = { params: Promise<{ id: string }> };

// The business's own domain (owners and admins).
//   POST { domain }  connect it; answers the DNS records to add
//   GET              check whether the DNS records are right yet
//   DELETE           disconnect it

async function run(req: NextRequest, props: Props, action: (id: string) => Promise<unknown>) {
  try {
    const { id } = await props.params;
    await connectToDb();
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    if (!domainsConfigured()) {
      return mobileError("Custom domains aren't switched on yet. Your free address still works.", 503, null, "DOMAINS_OFF");
    }
    await action(id);
    return mobileOk(await siteView(id));
  } catch (error: any) {
    if (error instanceof DomainProblem) return mobileError(error.message, error.status, null, error.code);
    if (error instanceof DomainsNotConfigured) return mobileError(error.message, 503, null, "DOMAINS_OFF");
    if (error instanceof VercelApiError) {
      console.error("Vercel domains API", error.status, error.code, error.message);
      return mobileError("The domain service didn't answer properly. Try again in a minute.", 502, null, "DOMAIN_SERVICE");
    }
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

export function POST(req: NextRequest, props: Props) {
  return run(req, props, async (id) => {
    const body = await req.json().catch(() => null);
    const name = cleanCustomDomain(body?.domain);
    if (!name) {
      throw new DomainProblem(400, "VALIDATION_ERROR", "That isn't a domain we can connect. Type it like yourbusiness.com.au");
    }
    await connectDomain(id, name);
  });
}

export function GET(req: NextRequest, props: Props) {
  return run(req, props, (id) => checkDomain(id));
}

export function DELETE(req: NextRequest, props: Props) {
  return run(req, props, (id) => removeDomain(id));
}
