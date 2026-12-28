<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AkunController extends Controller
{
    // Ganti nama tampil akun sendiri (semua peran). Bukan peristiwa
    // keamanan, jadi sesi lain tidak dicabut.
    public function ubahNama(Request $request)
    {
        $data = $request->validate([
            'nama' => ['required', 'string', 'max:100'],
        ], [
            'nama.required' => 'Nama tidak boleh kosong.',
            'nama.max' => 'Nama terlalu panjang (maksimal 100 karakter).',
        ]);
        $user = $request->user();
        $user->name = trim($data['nama']);
        $user->save();
        return response()->json(['pesan' => 'Nama diubah.', 'user' => $user]);
    }

    // Ubah kata sandi sendiri untuk semua role yang sedang masuk.
    // Sandi lama wajib benar; sesudah ganti, semua token lain akun ini
    // dicabut supaya sesi di perangkat lain ikut mati, kecuali token
    // yang sedang dipakai pada permintaan ini.
    public function ubahSandi(Request $request)
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['pesan' => 'Belum masuk.'], 401);
        }
        $data = $request->validate([
            'sandi_lama' => ['required', 'string'],
            'sandi_baru' => ['required', 'string', 'min:8', 'max:72'],
            'sandi_baru_confirmation' => ['required', 'string'],
        ]);
        if (!Hash::check($data['sandi_lama'], $user->password)) {
            return response()->json(['pesan' => 'Kata sandi lama salah.'], 422);
        }
        if ($data['sandi_baru'] !== $data['sandi_baru_confirmation']) {
            return response()->json(['pesan' => 'Ulangi kata sandi baru tidak sama.'], 422);
        }
        if (Hash::check($data['sandi_baru'], $user->password)) {
            return response()->json(['pesan' => 'Kata sandi baru harus berbeda dari yang lama.'], 422);
        }
        $user->password = Hash::make($data['sandi_baru']);
        $user->save();
        $tokenAktif = $user->currentAccessToken();
        if ($tokenAktif) {
            $user->tokens()->where('id', '!=', $tokenAktif->id)->delete();
        }
        return response()->json(['pesan' => 'Kata sandi berhasil diubah.']);
    }
}
