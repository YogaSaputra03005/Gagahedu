import { useEffect, useState } from 'react';

export function isDocumentFullscreen() {
    if (typeof document === 'undefined') {
        return false;
    }
    const byApi = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    const byViewport =
        typeof window !== 'undefined' &&
        Boolean(window.screen) &&
        window.innerWidth >= window.screen.width - 2 &&
        window.innerHeight >= window.screen.height - 2;
    return byApi || byViewport;
}

export function toggleFullscreen() {
    if (typeof document === 'undefined') {
        return;
    }
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (!fsEl) {
        const root = document.documentElement;
        (root.requestFullscreen || root.webkitRequestFullscreen)?.call(root)?.catch?.(() => {});
    } else {
        (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
    }
}

export function useFullscreen() {
    const [isFullscreen, setIsFullscreen] = useState(() => isDocumentFullscreen());

    useEffect(() => {
        const sync = () => {
            const active = isDocumentFullscreen();
            setIsFullscreen(active);
            document.documentElement.classList.toggle('lp-fullscreen', active);
        };

        document.addEventListener('fullscreenchange', sync);
        document.addEventListener('webkitfullscreenchange', sync);
        window.addEventListener('resize', sync);
        sync();

        return () => {
            document.removeEventListener('fullscreenchange', sync);
            document.removeEventListener('webkitfullscreenchange', sync);
            window.removeEventListener('resize', sync);
        };
    }, []);

    return [isFullscreen, toggleFullscreen];
}
