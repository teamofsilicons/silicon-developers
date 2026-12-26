/**
 * A plain link that looks like a button, for the public pages: Silicon UI's ButtonLink, which renders on the server as
 * an <a> (no client router, no script).
 *
 *   <Action href="/docs">Read the docs</Action>
 *   <Action href="/docs/apps/start/publish" variant="secondary">Publish an app</Action>
 */
import { ButtonLink, type ButtonLinkProps } from "@teamofsilicons/silicon-ui/button-link";

export type ActionProps = Omit<ButtonLinkProps, "as">;

export function Action(props: ActionProps) {
  return <ButtonLink {...props} />;
}
