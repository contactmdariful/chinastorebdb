/** Video URL → embeddable player URL (admin description editor only). */
export type EmbedProvider = 'youtube' | 'facebook';

export interface VideoEmbed {
  provider: EmbedProvider;
  src: string;
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,20}$/;

function youtubeId(url: URL): string | null {
  const host = url.hostname.replace(/^www\.|^m\./, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else {
      const match = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/);
      id = match?.[1] ?? null;
    }
  }
  return id && YOUTUBE_ID.test(id) ? id : null;
}

function isFacebookVideo(url: URL): boolean {
  const host = url.hostname.replace(/^www\.|^m\.|^web\./, '');
  if (host === 'fb.watch') return url.pathname.length > 1;
  if (host !== 'facebook.com') return false;
  return /\/videos\/|\/watch\/?|\/reel\/|\/share\/v\//.test(url.pathname + '/') || url.searchParams.has('v');
}

export function parseVideoUrl(input: string): VideoEmbed | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const id = youtubeId(url);
  if (id) return { provider: 'youtube', src: `https://www.youtube-nocookie.com/embed/${id}` };
  if (isFacebookVideo(url)) {
    url.protocol = 'https:';
    const href = encodeURIComponent(url.toString());
    return { provider: 'facebook', src: `https://www.facebook.com/plugins/video.php?href=${href}&show_text=false` };
  }
  return null;
}
