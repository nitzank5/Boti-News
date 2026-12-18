import { accessEmail } from '../../_lib/access';
import { json, type Env } from '../../_lib/db';

export const onRequest: PagesFunction<Env> = async ({ request, env, next, data }) => {
  const email = await accessEmail(request, env.ACCESS_TEAM_DOMAIN, env.ACCESS_AUD);
  if (!email) return json({ error: 'unauthorized' }, 401);
  (data as { email?: string }).email = email;
  return next();
};
