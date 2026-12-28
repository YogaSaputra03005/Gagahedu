<?php

namespace App\Http\Controllers;

use App\Models\Bab;
use App\Models\HasilSesi;
use App\Models\Kelas;
use App\Models\Materi;
use App\Models\Murid;
use App\Models\Sekolah;
use App\Models\Soal;
use App\Models\User;
use Illuminate\Http\Request;

class PublikController extends Controller
{
    // Daftar bab template (bank bawaan, pemilik_id kosong)
    public function templateBab()
    {
        $bab = Bab::whereNull('pemilik_id')
            ->withCount(['soal', 'materi'])
            ->orderBy('kelas')
            ->orderBy('urutan')
            ->get();

        return response()->json($bab);
    }

    // Daftar materi bahan ajar satu bab untuk penampil materi di
    // layar main (siswa tidak masuk, jadi jalur ini publik; isinya
    // hanya judul + tautan berkas bahan ajar).
    public function materiBab(int $id)
    {
        $bab = Bab::find($id);
        if (!$bab) {
            return response()->json(['pesan' => 'Bab tidak ditemukan.'], 404);
        }
        $materi = Materi::where('bab_id', $bab->id)->orderBy('id')->get()
            ->map(fn ($m) => $m->bentuk());
        return response()->json($materi);
    }

    // Soal template: ?bab={id} untuk satu bab, ?kelas={1-6} untuk campuran satu kelas
    public function templateSoal(Request $request)
    {
        $query = Soal::query();

        if ($request->filled('bab')) {
            $query->where('bab_id', $request->integer('bab'));
        } elseif ($request->filled('kelas')) {
            $query->where('kelas', $request->integer('kelas'));
        } else {
            return response()->json(['pesan' => 'Isi parameter bab atau kelas.'], 422);
        }

        return response()->json(
            $query->get(['id', 'bab_id', 'kelas', 'pertanyaan', 'media', 'pilihan', 'jawaban_benar'])
        );
    }

    // Seluruh bank template dalam SATU balasan (bab + soal per kelas),
    // supaya aplikasi tidak perlu 7 permintaan berurutan saat dibuka.
    public function templateBank()
    {
        $bab = Bab::whereNull('pemilik_id')
            ->withCount(['soal', 'materi'])
            ->orderBy('kelas')
            ->orderBy('urutan')
            ->get();

        $soalPerKelas = [];
        foreach (range(1, 6) as $g) {
            $soalPerKelas[(string) $g] = Soal::where('kelas', $g)
                ->get(['id', 'bab_id', 'kelas', 'pertanyaan', 'media', 'pilihan', 'jawaban_benar']);
        }

        return response()->json(['bab' => $bab, 'soalPerKelas' => $soalPerKelas]);
    }

    // Gerbang bersama: cari kelas dari kode + pastikan langganan sekolah
    // pemiliknya aktif. Mengembalikan [kelas, guru, sekolah] atau
    // response error yang siap dikirim.
    private function kelasAktif(string $kode)
    {
        $kelas = Kelas::where('kode_kelas', $kode)->where('aktif', true)->first();

        if (!$kelas) {
            return response()->json(['pesan' => 'Kode kelas tidak ditemukan.'], 404);
        }

        $guru = User::find($kelas->guru_id);
        $sekolah = $guru && $guru->sekolah_id ? Sekolah::find($guru->sekolah_id) : null;

        $langgananAktif = $sekolah
            && $sekolah->status_langganan === 'aktif'
            && ($sekolah->langganan_sampai === null || $sekolah->langganan_sampai->gte(now()->startOfDay()));

        if (!$langgananAktif) {
            return response()->json(['pesan' => 'Langganan sekolah untuk kelas ini belum aktif.'], 403);
        }

        return [$kelas, $guru, $sekolah];
    }

    // Cek kode kelas untuk layar START siswa
    public function cekKelas(string $kode)
    {
        $hasil = $this->kelasAktif($kode);
        if ($hasil instanceof \Illuminate\Http\JsonResponse) {
            return $hasil;
        }
        [$kelas, $guru, $sekolah] = $hasil;

        $bab = Bab::where('pemilik_id', $guru->id)
            ->where('terkunci', false)
            ->where(function ($q) use ($kelas) {
                $q->whereNull('kelas_id')->orWhere('kelas_id', $kelas->id);
            })
            ->withCount(['soal', 'materi'])
            ->orderBy('kelas')
            ->orderBy('urutan')
            ->get();

        // Soal tiap bab disertakan sekalian: satu permintaan cukup
        // untuk masuk kelas dan langsung main.
        $soalPerBab = Soal::whereIn('bab_id', $bab->pluck('id'))
            ->get(['id', 'bab_id', 'kelas', 'pertanyaan', 'media', 'pilihan', 'jawaban_benar'])
            ->groupBy('bab_id');
        $bab = $bab->map(fn ($b) => array_merge($b->toArray(), [
            'soal' => array_values(($soalPerBab[$b->id] ?? collect())->all()),
        ]));

        return response()->json([
            'kelas' => $kelas,
            'guru' => $guru->only(['id', 'name']),
            'sekolah' => $sekolah->only(['id', 'nama']),
            'bab' => $bab,
            // Daftar murid kelas ini untuk layar pemilih nama
            // sebelum main; hanya nama + id, tanpa data lain.
            'murid' => Murid::where('kelas_id', $kelas->id)
                ->orderBy('nama')
                ->get(['id', 'nama']),
        ]);
    }

    // Soal milik guru untuk satu bab: /api/kelas/{kode}/soal?bab={id}
    public function soalKelas(Request $request, string $kode)
    {
        $hasil = $this->kelasAktif($kode);
        if ($hasil instanceof \Illuminate\Http\JsonResponse) {
            return $hasil;
        }
        [$kelas, $guru] = $hasil;

        $bab = Bab::where('id', $request->integer('bab'))
            ->where('pemilik_id', $guru->id)
            ->first();

        if (!$bab) {
            return response()->json(['pesan' => 'Bab tidak ditemukan.'], 404);
        }

        if ($bab->terkunci) {
            return response()->json(['pesan' => 'Bab ini sedang dikunci oleh gurumu.'], 403);
        }

        if ($bab->kelas_id !== null && $bab->kelas_id !== $kelas->id) {
            return response()->json(['pesan' => 'Bab ini khusus untuk kelas lain.'], 403);
        }

        return response()->json(
            Soal::where('bab_id', $bab->id)->get(['id', 'bab_id', 'kelas', 'pertanyaan', 'media', 'pilihan', 'jawaban_benar'])
        );
    }

    // Simpan hasil satu sesi main (Kuis) dari jalur kode kelas:
    // POST /api/hasil { kode, bab_id, mode, permainan, skor, jumlah_benar, total_soal }
    public function simpanHasil(Request $request)
    {
        $data = $request->validate([
            'kode' => ['required', 'string'],
            'bab_id' => ['nullable', 'integer'],
            'mode' => ['required', 'in:kuis,duel,benda,kedai,interaktif'],
            'permainan' => ['nullable', 'string', 'max:30', 'regex:/^[a-z0-9-]+$/'],
            'bab_judul' => ['nullable', 'string', 'max:255'],
            'skor' => ['nullable', 'array'],
            'jumlah_benar' => ['required', 'integer', 'min:0'],
            'total_soal' => ['required', 'integer', 'min:1'],
            // Batas longgar: sesi sah bisa panjang (Duel Silat
            // Sembuh memperpanjang, Tarik Tambang 3 siklus, bab
            // guru >50 soal). Frontend memotong detail ke 500
            // pertama, jadi sesi tidak pernah gagal tercatat
            // hanya karena rincian kepanjangan.
            'detail' => ['nullable', 'array', 'max:500'],
            // 's' = id soal bank; 't' = teks ronde untuk isi yang
            // tidak punya baris soal di server (Belajar Interaktif).
            'detail.*.s' => ['nullable', 'integer'],
            'detail.*.t' => ['nullable', 'string', 'max:150'],
            'detail.*.b' => ['required_with:detail', 'boolean'],
            'murid_id' => ['nullable', 'integer'],
            'murid_kanan_id' => ['nullable', 'integer'],
        ]);

        $hasil = $this->kelasAktif($data['kode']);
        if ($hasil instanceof \Illuminate\Http\JsonResponse) {
            return $hasil;
        }
        [$kelas] = $hasil;

        // Bab hanya diterima kalau template atau milik guru kelas ini.
        // Judulnya dibekukan ke sesi: bab boleh dihapus gurunya kapan
        // saja, riwayat anak tetap menyebut nama bab aslinya.
        $babId = null;
        // Belajar Interaktif tidak punya baris bab di server (isi
        // bawaan aplikasi): judul babnya dikirim klien dan dibekukan
        // apa adanya, sama seperti judul bab biasa dibekukan.
        $babJudul = ($data['mode'] === 'interaktif' && !empty($data['bab_judul']))
            ? $data['bab_judul'] : null;
        if (!empty($data['bab_id'])) {
            $bab = Bab::find($data['bab_id']);
            if ($bab && ($bab->pemilik_id === null || $bab->pemilik_id === $kelas->guru_id)) {
                $babId = $bab->id;
                $babJudul = $bab->judul;
            }
        }

        // Rincian per soal untuk analisis guru: soal mana yang
        // dijawab benar pada percobaan pertama, mana yang tidak.
        $detail = null;
        if (!empty($data['detail'])) {
            $detail = array_values(array_filter(array_map(
                fn ($d) => [
                    's' => !empty($d['s']) ? (int) $d['s'] : null,
                    't' => !empty($d['t']) ? mb_substr(trim($d['t']), 0, 150) : null,
                    'b' => (bool) $d['b'],
                ],
                $data['detail']
            ), fn ($d) => $d['s'] !== null || $d['t'] !== null));
        }

        // Murid hanya diterima kalau benar murid kelas ini;
        // selain itu sesi tercatat sebagai sesi kelas (kosong).
        $muridId = null;
        if (!empty($data['murid_id'])) {
            $murid = Murid::where('id', $data['murid_id'])
                ->where('kelas_id', $kelas->id)
                ->first();
            if ($murid) {
                $muridId = $murid->id;
            }
        }

        // Duel per siswa (poin 10 revisi dosen): lawan main ikut
        // dicatat di dalam skor bila dua-duanya murid kelas ini dan
        // berbeda orang; pemenang dihitung di server dari skor akhir.
        $skor = $data['skor'] ?? null;
        if ($data['mode'] === 'duel' && $muridId && !empty($data['murid_kanan_id'])) {
            $kanan = Murid::where('id', $data['murid_kanan_id'])
                ->where('kelas_id', $kelas->id)
                ->first();
            if ($kanan && $kanan->id !== $muridId) {
                $skor = is_array($skor) ? $skor : [];
                $skor['murid_kanan_id'] = $kanan->id;
                $g = (int) ($skor['gagah'] ?? 0);
                $r = (int) ($skor['rangkong'] ?? 0);
                $skor['pemenang'] = $g > $r ? 'kiri' : ($r > $g ? 'kanan' : 'seri');
            }
        }

        $sesi = HasilSesi::create([
            'kelas_id' => $kelas->id,
            'murid_id' => $muridId,
            'bab_id' => $babId,
            'bab_judul' => $babJudul,
            'mode' => $data['mode'],
            'permainan' => in_array($data['mode'], ['duel', 'benda', 'interaktif'], true) ? ($data['permainan'] ?? null) : null,
            'skor' => $skor,
            'jumlah_benar' => min($data['jumlah_benar'], $data['total_soal']),
            'total_soal' => $data['total_soal'],
            'detail' => $detail,
        ]);

        return response()->json(['pesan' => 'Hasil tersimpan.', 'id' => $sesi->id], 201);
    }
}
