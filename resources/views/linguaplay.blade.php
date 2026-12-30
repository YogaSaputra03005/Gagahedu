@php
    $isViteHot = is_file(public_path('hot'));
    $manifestPath = public_path('build/manifest.json');
    $manifest = (! $isViteHot && is_file($manifestPath))
        ? (json_decode((string) file_get_contents($manifestPath), true) ?: [])
        : [];
    $fontsCss = null;
    foreach ($manifest as $key => $entry) {
        if (str_starts_with((string) $key, '_fonts-') && str_ends_with((string) $key, '.css') && ! empty($entry['file'])) {
            $fontsCss = '/build/' . ltrim((string) $entry['file'], '/');
            break;
        }
    }
    $lpCss = ! empty($manifest['resources/css/linguaplay.css']['file'])
        ? '/build/' . ltrim((string) $manifest['resources/css/linguaplay.css']['file'], '/')
        : null;
    $lpJs = ! empty($manifest['resources/js/linguaplay/app.jsx']['file'])
        ? '/build/' . ltrim((string) $manifest['resources/js/linguaplay/app.jsx']['file'], '/')
        : null;
@endphp
<!DOCTYPE html>
<html lang="id">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="csrf-token" content="{{ csrf_token() }}">
        <meta name="theme-color" content="#16263E">
        <meta name="description" content="LinguaPlay — Game pembelajaran Bahasa Inggris interaktif terintegrasi dengan GagahEdu.">

        <title>LinguaPlay — Belajar Bahasa Inggris | GagahEdu</title>

        <link rel="icon" type="image/png" href="/images/penguin-avatar.png">

        @if ($isViteHot || (! $lpCss && ! $lpJs))
            @fonts
            @viteReactRefresh
            @vite(['resources/css/linguaplay.css', 'resources/js/linguaplay/app.jsx'])
        @else
            @if ($fontsCss)
                <link rel="stylesheet" href="{{ $fontsCss }}">
            @endif
            @if ($lpCss)
                <link rel="stylesheet" href="{{ $lpCss }}">
            @endif
            @if ($lpJs)
                <script type="module" src="{{ $lpJs }}"></script>
            @endif
        @endif
    </head>
    <body class="bg-[#FBF8F1] text-[#16263E] antialiased min-h-screen">
        <div id="app"></div>
    </body>
</html>
