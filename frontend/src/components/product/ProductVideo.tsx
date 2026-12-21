import { useState, useRef, useEffect } from 'react';
import { Play, Pause, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface ProductVideoProps {
  url: string;
  autoPlay?: boolean;
  className?: string;
}

type VideoType = 'youtube' | 'vimeo' | 'direct';

const parseVideoUrl = (url: string): { type: VideoType; id: string } => {
  // YouTube patterns
  const youtubeMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  if (youtubeMatch) {
    return { type: 'youtube', id: youtubeMatch[1] };
  }
  
  // Vimeo patterns
  const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch) {
    return { type: 'vimeo', id: vimeoMatch[1] };
  }
  
  // Direct video URL
  return { type: 'direct', id: url };
};

/** Each embedded video needs a user gesture; load/idle must never start it. */
const useEmbedReady = (url: string) => {
  const [state, setState] = useState({ url, ready: false });
  if (state.url !== url) {
    setState({ url, ready: false });
  }
  return [state.url === url && state.ready, () => setState({ url, ready: true })] as const;
};

const ProductVideo = ({ url, autoPlay = false, className }: ProductVideoProps) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  
  const { type, id } = parseVideoUrl(url);
  const [embedReady, startEmbed] = useEmbedReady(url);
  const posterUrl = type === 'youtube' ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;

  useEffect(() => {
    if (!posterUrl) return;
    const existing = document.querySelector<HTMLLinkElement>('link[data-product-media-preload]');
    const preload = existing ?? document.createElement('link');
    preload.rel = 'preload';
    preload.as = 'image';
    preload.href = posterUrl;
    preload.setAttribute('fetchpriority', 'high');
    preload.setAttribute('data-product-media-preload', 'true');
    if (!existing) document.head.appendChild(preload);
    return () => preload.remove();
  }, [posterUrl]);
  
  useEffect(() => {
    const video = videoRef.current;
    if (type !== 'direct' || !video) return;
    let active = true;
    setIsPlaying(false);
    setAutoplayBlocked(false);
    setIsMuted(false);
    video.defaultMuted = false;
    video.muted = false;
    if (autoPlay) {
      void video.play().catch(() => {
        // Respect browser policy: wait for a click, never retry muted.
        if (active) { setIsPlaying(false); setAutoplayBlocked(true); }
      });
    }
    return () => { active = false; };
  }, [type, autoPlay, url]);
  
  const togglePlay = () => {
    if (type === 'direct' && videoRef.current) {
      if (!videoRef.current.paused) {
        videoRef.current.pause();
      } else {
        videoRef.current.muted = false;
        setIsMuted(false);
        void videoRef.current.play().catch(() => setIsPlaying(false));
      }
    }
  };
  
  const toggleMute = () => {
    if (type === 'direct' && videoRef.current) {
      videoRef.current.muted = !isMuted;
      setIsMuted(!isMuted);
    }
  };
  
  if (type !== 'direct') {
    return (
      <div data-product-video className={cn("relative w-full h-full bg-muted", className)}>
        <div data-product-video-poster hidden={embedReady} className="absolute inset-0">
        {posterUrl && (
          <img
            src={posterUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover"
            loading="eager"
            fetchPriority="high"
            decoding="async"
            width={480}
            height={360}
          />
        )}
        <Button
          variant="ghost"
          type="button"
          onClick={startEmbed}
          className="absolute inset-0 h-full w-full rounded-none p-0 hover:bg-transparent"
          aria-label="Play video"
        >
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-background/80 text-foreground shadow-lg">
            <Play className="h-8 w-8 ml-1" />
          </span>
        </Button>
        </div>
        {embedReady && (
        <div data-product-video-embed className="absolute inset-0">
        <iframe
          src={type === 'youtube'
            ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=0&playsinline=1&loop=1&playlist=${id}&controls=1&modestbranding=1&rel=0`
            : `https://player.vimeo.com/video/${id}?autoplay=1&muted=0&playsinline=1&loop=1&background=0`}
          className="absolute inset-0 w-full h-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          title="Product Video"
        />
        </div>
        )}
      </div>
    );
  }
  
  // Direct Video (MP4, WebM, etc.)
  return (
    <div 
      ref={containerRef}
      className={cn("relative w-full h-full group", className)}
      onMouseEnter={() => setShowControls(true)}
      onMouseLeave={() => setShowControls(false)}
    >
      <video
        ref={videoRef}
        src={url}
        className="w-full h-full object-cover"
        loop
        muted={isMuted}
        playsInline
        autoPlay={autoPlay}
        onPlay={() => { setIsPlaying(true); setAutoplayBlocked(false); }}
        onPause={() => setIsPlaying(false)}
        onVolumeChange={(event) => setIsMuted(event.currentTarget.muted)}
      />
      
      {/* Video Controls Overlay */}
      {autoplayBlocked && !isPlaying ? (
        <div className="absolute inset-0 flex items-center justify-center bg-foreground/40">
          <Button
            size="lg"
            className="h-auto gap-3 rounded-full px-6 py-4 text-base font-semibold shadow-lg [&_svg]:size-6"
            onClick={togglePlay}
            aria-label="শব্দসহ ভিডিও চালান"
          >
            <Play className="h-6 w-6 fill-current" />
            শব্দসহ ভিডিও চালান
            <Volume2 className="h-5 w-5" />
          </Button>
        </div>
      ) : (
      <div 
        className={cn(
          "absolute inset-0 flex items-center justify-center bg-foreground/20 transition-opacity",
          showControls || !isPlaying ? "opacity-100" : "opacity-0"
        )}
      >
        <Button
          variant="ghost"
          size="icon"
          className="h-16 w-16 rounded-full bg-background/80 hover:bg-background/90 text-foreground"
          onClick={togglePlay}
          aria-label={isPlaying ? 'Pause video' : 'Play video'}
        >
          {isPlaying ? (
            <Pause className="h-8 w-8" />
          ) : (
            <Play className="h-8 w-8 ml-1" />
          )}
        </Button>
      </div>
      )}
      
      {/* Mute Button */}
      <Button
        variant="ghost"
        size="icon"
        className={cn(
          "absolute bottom-3 right-3 bg-background/80 hover:bg-background/90 transition-opacity",
          showControls ? "opacity-100" : "opacity-0 group-hover:opacity-100"
        )}
        onClick={toggleMute}
        aria-label={isMuted ? 'Unmute video' : 'Mute video'}
      >
        {isMuted ? (
          <VolumeX className="h-4 w-4" />
        ) : (
          <Volume2 className="h-4 w-4" />
        )}
      </Button>
    </div>
  );
};

export default ProductVideo;
