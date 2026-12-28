<?php

namespace App\Http\Controllers;

use App\Models\Bab;
use App\Models\HasilSesi;
use App\Models\Kelas;
use App\Models\Murid;
use App\Models\Sekolah;
use App\Models\Soal;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class SekolahController extends Controller
{
    // Sekolah milik akun yang login (hanya role sekolah)
    private function sekolahSaya(Request $request): ?Sekolah
    {
        $user = $request->user();
        if (!$user || $user->role !== 'sekolah' || !$user->sekolah_id) {
            return null;
        }
        return Sekolah::find($user->sekolah_id);
    }

    private function langgananAktif(?Sekolah $sekolah): bool
    {
        return $sekolah
            && $sekolah->status_langganan === 'aktif'
            && ($sekolah->langganan_sampai === null || $sekolah->langganan_sampai->gte(now()->startOfDay()));
    }

    private function kodeUnik(): string
    {
        do {
            $kode = (string) random_int(1000, 9999);
        } while (Kelas::where('kode_kelas', $kode)->exists());
        return $kode;
    }

    // Daftar guru di sekolah ini + kelas-kelas mereka
    // Ringkasan pemakaian sekolah ini: jumlah guru, kelas, murid,
    // bab, dan sesi main yang tercatat dari kelas-kelas gurunya.
    public function ringkasan(Request $request)
    {
        $sekolah = $this->sekolahSaya($request);
        if (!$sekolah) {
            return response()->json(['pesan' => 'Khusus akun sekolah.'], 403);
        }
        $guruIds = User::where('sekolah_id', $sekolah->id)->where('role', 'guru')->pluck('id');
        $kelasIds = Kelas::whereIn('guru_id', $guruIds)->pluck('id');
        return response()->json([
            'guru' => $guruIds->count(),
            'kelas' => $kelasIds->count(),
            'murid' => Murid::whereIn('kelas_id', $kelasIds)->count(),
            'bab' => Bab::whereIn('pemilik_id', $guruIds)->count(),
            'sesi' => HasilSesi::whereIn('kelas_id', $kelasIds)->count(),
            'sesi_bulan_ini' => HasilSesi::whereIn('kelas_id', $kelasIds)
                ->where('created_at', '>=', now()->startOfMonth())->count(),
        ]);
    }

    public function indexGuru(Request $request)
    {
        $sekolah = $this->sekolahSaya($request);
        if (!$sekolah) {
            return response()->json(['pesan' => 'Khusus akun sekolah.'], 403);
        }

        $guru = User::where('sekolah_id', $sekolah->id)
            ->where('role', 'guru')
            ->orderBy('name')
            ->get(['id', 'name', 'email', 'created_at']);

        $kelas = Kelas::whereIn('guru_id', $guru->pluck('id'))->get();

        return response()->json($guru->map(function ($g) use ($kelas) {
            return [
                'id' => $g->id,
                'name' => $g->name,
                'email' => $g->email,
                'kelas' => $kelas->where('guru_id', $g->id)->values(),
            ];
        }));
    }

    // Semua kelas di sekolah ini lintas guru: nama, tingkat, guru
    // pengampu, jumlah murid, aktivitas main, dan daftar muridnya
    // (nama + nomor absen) untuk laman Kelas dashboard sekolah.
    // Hanya baca — mengubah kelas/murid tetap urusan guru pemiliknya.
    public function indexKelas(Request $request)
    {
        $sekolah = $this->sekolahSaya($request);
        if (!$sekolah) {
            return response()->json(['pesan' => 'Khusus akun sekolah.'], 403);
        }
        $gurus = User::where('sekolah_id', $sekolah->id)->where('role', 'guru')->get()->keyBy('id');
        $kelasSemua = Kelas::whereIn('guru_id', $gurus->keys())
            ->orderByRaw('tingkat IS NULL, tingkat')
            ->orderBy('nama_kelas')
            ->get();
        $muridPerKelas = Murid::whereIn('kelas_id', $kelasSemua->pluck('id'))
            ->orderByRaw('nomor_absen IS NULL, nomor_absen')
            ->orderBy('nama')
            ->get(['id', 'kelas_id', 'nama', 'nomor_absen'])
            ->groupBy('kelas_id');

        return response()->json($kelasSemua->map(function ($kelas) use ($gurus, $muridPerKelas) {
            $guru = $gurus->get($kelas->guru_id);
            $murid = $muridPerKelas->get($kelas->id, collect());
            $benar = (int) HasilSesi::where('kelas_id', $kelas->id)->sum('jumlah_benar');
            $total = (int) HasilSesi::where('kelas_id', $kelas->id)->sum('total_soal');
            $terakhir = HasilSesi::where('kelas_id', $kelas->id)->max('created_at');
            return [
                'id' => $kelas->id,
                'nama' => $kelas->nama_kelas,
                'tingkat' => $kelas->tingkat,
                'aktif' => (bool) $kelas->aktif,
                'guru' => $guru ? ['id' => $guru->id, 'name' => $guru->name, 'email' => $guru->email] : null,
                'murid' => $murid->count(),
                'sesi' => HasilSesi::where('kelas_id', $kelas->id)->count(),
                'ketepatan' => $total > 0 ? (int) round($benar / $total * 100) : null,
                'terakhir' => $terakhir ? \Illuminate\Support\Carbon::parse($terakhir)->toISOString() : null,
                'daftar_murid' => $murid->map(fn ($m) => [
                    'id' => $m->id,
                    'nama' => $m->nama,
                    'nomor_absen' => $m->nomor_absen,
                ])->values(),
            ];
        })->values());
    }

    // Buat akun guru baru + kelas pertamanya (kode kelas acak unik)
    public function storeGuru(Request $request)
    {
        $sekolah = $this->sekolahSaya($request);
        if (!$sekolah) {
            return response()->json(['pesan' => 'Khusus akun sekolah.'], 403);
        }
        if (!$this->langgananAktif($sekolah)) {
            return response()->json(['pesan' => 'Langganan sekolah belum aktif.'], 403);
        }

        $data = $request->validate([
            'nama' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8'],
            'nama_kelas' => ['nullable', 'string', 'max:255'],
        ]);

        $guru = User::create([
            'name' => $data['nama'],
            'email' => $data['email'],
            'password' => $data['password'],
            'role' => 'guru',
            'sekolah_id' => $sekolah->id,
        ]);

        $kelas = Kelas::create([
            'guru_id' => $guru->id,
            'nama_kelas' => $data['nama_kelas'] ?? 'Kelas Saya',
            'kode_kelas' => $this->kodeUnik(),
            'aktif' => true,
        ]);

        return response()->json([
            'guru' => $guru->only(['id', 'name', 'email']),
            'kelas' => $kelas,
        ], 201);
    }

    // Hapus akun guru beserta bab, soal, dan kelas miliknya
    public function destroyGuru(Request $request, int $id)
    {
        $sekolah = $this->sekolahSaya($request);
        if (!$sekolah) {
            return response()->json(['pesan' => 'Khusus akun sekolah.'], 403);
        }

        $guru = User::where('id', $id)
            ->where('role', 'guru')
            ->where('sekolah_id', $sekolah->id)
            ->first();

        if (!$guru) {
            return response()->json(['pesan' => 'Guru tidak ditemukan.'], 404);
        }

        $babIds = Bab::where('pemilik_id', $guru->id)->pluck('id');
        Soal::whereIn('bab_id', $babIds)->delete();
        Bab::whereIn('id', $babIds)->delete();
        $guru->delete(); // kelasnya ikut terhapus oleh cascade foreign key

        return response()->json(['pesan' => 'Akun guru dihapus.']);
    }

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

    // Rekap menyeluruh untuk kepala sekolah: aktivitas per guru dan
    // per kelas di sekolah ini — berapa kelas/murid/bab/sesi yang
    // ditangani tiap guru dan seberapa aktif tiap kelas bermain.
    public function rekap(Request $request)
    {
        $sekolah = $this->sekolahSaya($request);
        if (!$sekolah) {
            return response()->json(['pesan' => 'Khusus akun sekolah.'], 403);
        }
        $gurus = User::where('sekolah_id', $sekolah->id)->where('role', 'guru')->orderBy('name')->get();
        $perGuru = [];
        $perKelas = [];
        foreach ($gurus as $guru) {
            $kelasGuru = Kelas::where('guru_id', $guru->id)->orderBy('nama_kelas')->get();
            $kelasIds = $kelasGuru->pluck('id');
            $perGuru[] = [
                'id' => $guru->id,
                'name' => $guru->name,
                'email' => $guru->email,
                'kelas' => $kelasIds->count(),
                'murid' => Murid::whereIn('kelas_id', $kelasIds)->count(),
                'bab' => Bab::where('pemilik_id', $guru->id)->count(),
                'sesi' => HasilSesi::whereIn('kelas_id', $kelasIds)->count(),
                'terakhir' => ($t = HasilSesi::whereIn('kelas_id', $kelasIds)->max('created_at')) ? \Illuminate\Support\Carbon::parse($t)->toISOString() : null,
            ];
            foreach ($kelasGuru as $kelas) {
                $benar = (int) HasilSesi::where('kelas_id', $kelas->id)->sum('jumlah_benar');
                $total = (int) HasilSesi::where('kelas_id', $kelas->id)->sum('total_soal');
                $perKelas[] = [
                    'id' => $kelas->id,
                    'nama' => $kelas->nama_kelas,
                    'guru' => $guru->name,
                    'murid' => Murid::where('kelas_id', $kelas->id)->count(),
                    'sesi' => HasilSesi::where('kelas_id', $kelas->id)->count(),
                    'ketepatan' => $total > 0 ? (int) round($benar / $total * 100) : null,
                ];
            }
        }
        // Untuk grafik Beranda: sesi main 7 hari terakhir (termasuk
        // hari ini, hari tanpa sesi tetap muncul sebagai 0) dan
        // ketepatan keseluruhan sekolah.
        $semuaKelasIds = Kelas::whereIn('guru_id', $gurus->pluck('id'))->pluck('id');
        $tujuhHari = [];
        $senin = now()->startOfWeek();
        for ($i = 0; $i < 7; $i++) {
            $tanggal = $senin->copy()->addDays($i)->toDateString();
            $tujuhHari[] = [
                'tanggal' => $tanggal,
                'sesi' => HasilSesi::whereIn('kelas_id', $semuaKelasIds)->whereDate('created_at', $tanggal)->count(),
            ];
        }
        $benarSemua = (int) HasilSesi::whereIn('kelas_id', $semuaKelasIds)->whereBetween('created_at', [$senin->copy()->startOfDay(), $senin->copy()->addDays(6)->endOfDay()])->sum('jumlah_benar');
        $totalSemua = (int) HasilSesi::whereIn('kelas_id', $semuaKelasIds)->whereBetween('created_at', [$senin->copy()->startOfDay(), $senin->copy()->addDays(6)->endOfDay()])->sum('total_soal');
        $ketepatan = $totalSemua > 0 ? (int) round($benarSemua / $totalSemua * 100) : null;
        return response()->json(['per_guru' => $perGuru, 'per_kelas' => $perKelas, 'tujuh_hari' => $tujuhHari, 'ketepatan' => $ketepatan]);
    }

    // Reset kata sandi guru di sekolah ini. Sandi sementara dibuatkan
    // sistem, dikembalikan SATU KALI dalam balasan ini, dan semua
    // sesi masuk guru itu dicabut.
    public function resetSandiGuru(Request $request, int $id)
    {
        $sekolah = $this->sekolahSaya($request);
        if (!$sekolah) {
            return response()->json(['pesan' => 'Khusus akun sekolah.'], 403);
        }
        $guru = User::where('id', $id)
            ->where('role', 'guru')
            ->where('sekolah_id', $sekolah->id)
            ->first();
        if (!$guru) {
            return response()->json(['pesan' => 'Guru tidak ditemukan.'], 404);
        }
        $sandi = $this->sandiSementara();
        $guru->password = Hash::make($sandi);
        $guru->save();
        $guru->tokens()->delete();
        return response()->json(['sandi_sementara' => $sandi, 'nama' => $guru->name]);
    }
}
