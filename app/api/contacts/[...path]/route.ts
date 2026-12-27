import {NextRequest} from 'next/server';
import {contactsBackendUrl} from '@/lib/endpoints';
import {recordRequest} from '@/lib/health-metrics';
import {contactsProxyRoute} from '@/lib/server/contacts-routes';
import {integrationProxy} from '@/lib/server/integration-proxy';
export const dynamic='force-dynamic';
function handle(request:NextRequest){recordRequest('/api/contacts/[...path]');return integrationProxy(request,contactsBackendUrl(),contactsProxyRoute(request.nextUrl.pathname.slice('/api/contacts/'.length),request.method),'Contacts','Developer');}
export const GET=handle;export const POST=handle;export const PUT=handle;export const DELETE=handle;
