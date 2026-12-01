import "server-only";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

/**
 * Proves a request comes from this project's own GitHub build (Android apps workflow),
 * without any shared password: GitHub signs a short-lived "run token" (OIDC) that names
 * the repository, branch and workflow. We check GitHub's signature and those names.
 * The repository is matched by its number, which stays the same if it is renamed or moved.
 */
const ISSUER = "https://token.actions.githubusercontent.com";
const JWKS = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks`));
export const OIDC_AUDIENCE = "sunnyfoods-apps";
const REPOSITORY_ID = "1471471996"; // earvin-Icharge/Sunny-Foods
const BRANCHES = ["refs/heads/build/v1", "refs/heads/main"];
const WORKFLOW = "/.github/workflows/android-apk.yml@";

type GithubClaims = JWTPayload & { repository_id?: string; repository?: string; ref?: string; workflow_ref?: string; run_id?: string };

export class NotGithubBuild extends Error {}

export async function verifyGithubBuild(request: Request): Promise<GithubClaims> {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token || token === auth) throw new NotGithubBuild("Missing run token.");
  let payload: GithubClaims;
  try {
    ({ payload } = await jwtVerify<GithubClaims>(token, JWKS, { issuer: ISSUER, audience: OIDC_AUDIENCE, algorithms: ["RS256"] }));
  } catch {
    throw new NotGithubBuild("Run token not valid.");
  }
  if (payload.repository_id !== REPOSITORY_ID) throw new NotGithubBuild("Wrong repository.");
  if (!payload.ref || !BRANCHES.includes(payload.ref)) throw new NotGithubBuild("Wrong branch.");
  if (!payload.workflow_ref?.includes(WORKFLOW)) throw new NotGithubBuild("Wrong workflow.");
  return payload;
}
