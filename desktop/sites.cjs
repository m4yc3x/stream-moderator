const sites = {
  youtube: {
    home: 'https://www.youtube.com/',
    name: /^[\w-]{11}$/,
    login: 'https://www.youtube.com/signin',
    hosts: ['youtube.com', 'google.com']
  },
  twitch: {
    home: 'https://www.twitch.tv/',
    name: /^\w{1,25}$/,
    login: 'https://www.twitch.tv/login',
    hosts: ['twitch.tv']
  },
  kick: {
    home: 'https://kick.com/',
    name: /^[a-z\d_-]{1,40}$/,
    login: 'https://kick.com/',
    hosts: ['kick.com']
  }
};
function target(p, name) {
  if (!Object.hasOwn(sites, p) || typeof name !== 'string' || !sites[p].name.test(name))
    throw Error('Invalid stream.');
  const base = sites[p].home;
  return {
    p,
    name,
    chat: base + (p === 'youtube' ? 'live_chat?is_popout=1&v=' + name : 'popout/' + name + '/chat'),
    video: base + (p === 'youtube' ? 'watch?v=' + name : name)
  };
}
function sameChat(url, expected) {
  try {
    const a = new URL(url),
      b = new URL(expected);
    return (
      a.origin === b.origin &&
      a.pathname.replace(/\/$/, '') === b.pathname &&
      a.searchParams.get('v') === b.searchParams.get('v')
    );
  } catch {
    return false;
  }
}
function allowed(p, url) {
  try {
    const u = new URL(url);
    return (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      !u.port &&
      sites[p].hosts.some((h) => u.hostname === h || u.hostname.endsWith('.' + h))
    );
  } catch {
    return false;
  }
}
module.exports = { sites, target, allowed, sameChat };
