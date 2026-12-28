<?php

namespace App\Http\Controllers;

use App\Models\Bab;
use App\Models\Kelas;
use App\Models\Sekolah;
use App\Models\Soal;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class AdminController extends Controller
{
    // Semua endpoint panel admin hanya untuk role admin.
    private function gerbangAdmin(Request $request)
    {
        $user = $request->user();
        if (!$user || $user->role !== 'admin') {
            return response()->json(['pesan' => 'Khusus admin platform.'], 403);
        }
        return null;
    }

    private function bentukSekolah(Sekolah $s): array
    {
        $guruIds = User::where('role', 'guru')->where('sekolah_id', $s->id)->pluck('id');
        $akun = User::where('role', 'sekolah')->where('sekolah_id', $s->id)->first();
        return [
            'id' => $s->id,
            'nama' => $s->nama,
            'status_langganan' => $s->status_langganan,
            'langganan_sampai' => optional($s->langganan_sampai)->format('Y-m-d'),
            'dibuat' => optional($s->created_at)->format('Y-m-d'),
            'akun_nama' => $akun?->name,
            'akun_email' => $akun?->email,
            'guru' => $guruIds->count(),
            'kelas' => Kelas::whereIn('guru_id', $guruIds)->count(),
        ];
    }

    public function sekolahIndex(Request $request)
    {
        if ($e = $this->gerbangAdmin($request)) {
            return $e;
        }
        return response()->json(
            Sekolah::orderBy('nama')->get()->map(fn ($s) => $this->bentukSekolah($s))
        );
    }

    // Akun sekolah dibuatkan oleh admin platform (pendaftaran mandiri
    // sudah ditutup): sekolah lahir berstatus 'belum', lalu admin
    // mengaktifkan langganannya lewat sekolahUpdate seperti biasa.
    public function sekolahStore(Request $request)
    {
        if ($e = $this->gerbangAdmin($request)) {
            return $e;
        }
        $data = $request->validate([
            'nama_sekolah' => ['required', 'string', 'max:120'],
            'nama' => ['required', 'string', 'max:60'],
            'email' => ['required', 'email', 'max:120', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8', 'max:72'],
        ]);
        $sekolah = DB::transaction(function () use ($data) {
            $s = Sekolah::create([
                'nama' => $data['nama_sekolah'],
                'status_langganan' => 'belum',
                'langganan_sampai' => null,
            ]);
            User::create([
                'name' => $data['nama'],
                'email' => $data['email'],
                'password' => Hash::make($data['password']),
                'role' => 'sekolah',
                'sekolah_id' => $s->id,
            ]);
            return $s;
        });
        return response()->json($this->bentukSekolah($sekolah), 201);
    }

    public function sekolahUpdate(Request $request, int $id)
    {
        if ($e = $this->gerbangAdmin($request)) {
            return $e;
        }
        $sekolah = Sekolah::find($id);
        if (!$sekolah) {
            return response()->json(['pesan' => 'Sekolah tidak ditemukan.'], 404);
        }
        $data = $request->validate([
            'status_langganan' => ['required', 'string', 'in:belum,aktif,habis'],
            'langganan_sampai' => ['nullable', 'date'],
        ]);
        $sekolah->update([
            'status_langganan' => $data['status_langganan'],
            'langganan_sampai' => $data['langganan_sampai'] ?? null,
        ]);
        return response()->json($this->bentukSekolah($sekolah->fresh()));
    }

    // Menghapus sekolah sampah: hanya yang statusnya masih 'belum'
    // (belum pernah aktif). Semua akun dan isi milik sekolah itu
    // ikut dibersihkan supaya emailnya bebas dipakai lagi.

    // Kata sandi sementara hasil buatan sistem: 10 huruf/angka tanpa
    // karakter yang gampang tertukar (0/O, 1/l) karena akan dibacakan
    // atau diketik ulang oleh penerimanya.
    private function sandiSementara(): string
    {
        $abjad = 'abcdefghjkmnpqrstuvwxyz23456789';
        $sandi = '';
        for ($i = 0; $i < 10; $i++) {
            $sandi .= $abjad[random_int(0, strlen($abjad) - 1)];
        }
        return $sandi;
    }

    // Reset kata sandi akun sekolah (akun role sekolah milik sekolah
    // ini). Sandi sementara dibuatkan sistem, dikembalikan SATU KALI
    // dalam balasan ini, dan semua sesi masuk akun itu dicabut.
    public function resetSandiSekolah(Request $request, int $id)
    {
        if ($e = $this->gerbangAdmin($request)) {
            return $e;
        }
        $akun = User::where('role', 'sekolah')->where('sekolah_id', $id)->first();
        if (!$akun) {
            return response()->json(['pesan' => 'Akun sekolah tidak ditemukan.'], 404);
        }
        $sandi = $this->sandiSementara();
        $akun->password = Hash::make($sandi);
        $akun->save();
        $akun->tokens()->delete();
        return response()->json(['sandi_sementara' => $sandi, 'nama' => $akun->name]);
    }

    public function sekolahDestroy(Request $request, int $id)
    {
        if ($e = $this->gerbangAdmin($request)) {
            return $e;
        }
        $sekolah = Sekolah::find($id);
        if (!$sekolah) {
            return response()->json(['pesan' => 'Sekolah tidak ditemukan.'], 404);
        }
        if ($sekolah->status_langganan !== 'belum') {
            return response()->json(['pesan' => 'Hanya sekolah yang belum pernah aktif yang bisa dihapus.'], 422);
        }
        DB::transaction(function () use ($sekolah) {
            $guruIds = User::where('role', 'guru')->where('sekolah_id', $sekolah->id)->pluck('id');
            $babIds = Bab::whereIn('pemilik_id', $guruIds)->pluck('id');
            Soal::whereIn('bab_id', $babIds)->delete();
            Bab::whereIn('id', $babIds)->delete();
            Kelas::whereIn('guru_id', $guruIds)->delete();
            User::where('sekolah_id', $sekolah->id)->delete();
            $sekolah->delete();
        });
        return response()->json(['pesan' => 'Sekolah dihapus.']);
    }
}
