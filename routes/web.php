<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    $index = public_path('index.html');
    if (is_file($index)) {
        return response(file_get_contents($index), 200, [
            'Content-Type' => 'text/html; charset=UTF-8',
        ]);
    }

    return view('welcome');
});

Route::get('/linguaplay/{any?}', function () {
    return view('linguaplay');
})->where('any', '.*');
