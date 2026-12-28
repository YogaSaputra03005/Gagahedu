<?php

namespace App\Http\Controllers;

use App\Models\Absensi;
use App\Models\Bab;
use App\Models\HasilSesi;
use App\Models\Kelas;
use App\Models\Materi;
use App\Models\Murid;
use App\Models\Sekolah;
use App\Models\Soal;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class GuruController extends Controller
{
    private function guruSaya(Request $request)
    {
        $user = $request->user();
        return ($user && $user->role === 'guru') ? $user : null;
    }

    private function langgananAktif($guru): bool
    {
        if (!$guru || !$guru->sekolah_id) {
            return false;
        }
        $sekolah = Sekolah::find($guru->sekolah_id);
        return $sekolah
            && $sekolah->status_langganan === 'aktif'
            && ($sekolah->langganan_sampai === null || $sekolah->langganan_sampai->gte(now()->startOfDay()));
    }

    // Gerbang semua endpoint guru: role guru + langganan sekolah aktif.
    // Mengembalikan response error, atau null kalau boleh lanjut.
    private function gerbang(Request $request)
    {
        $guru = $this->guruSaya($request);
        if (!$guru) {
            return response()->json(['pesan' => 'Khusus akun guru.'], 403);
        }
        if (!$this->langgananAktif($guru)) {
            return response()->json(['pesan' => 'Langganan sekolahmu belum aktif.'], 403);
        }
        return null;
    }

    private function kodeUnik(): string
    {
        do {
            $kode = (string) random_int(1000, 9999);
        } while (Kelas::where('kode_kelas', $kode)->exists());
        return $kode;
    }

    private function kelasMilikSaya(Request $request, $id)
    {
        if (!$id) {
            return null;
        }
        return Kelas::where('id', $id)->where('guru_id', $request->user()->id)->first();
    }

    private function babSaya(Request $request, $id)
    {
        if (!$id) {
            return null;
        }
        return Bab::where('id', $id)->where('pemilik_id', $request->user()->id)->first();
    }

    // --- Kelas & kode kelas ---

    public function kelasSaya(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $kelas = Kelas::where('guru_id', $request->user()->id)->orderBy('id')->get();
        // Jumlah murid per kelas dihitung server dalam satu query
        // kelompok, supaya klien tidak perlu satu permintaan per kelas
        // hanya untuk menghitung murid (dulu: muat daftar kelas memicu
        // 1 + N permintaan dan makin berat seiring jumlah kelas).
        $hitung = Murid::whereIn('kelas_id', $kelas->pluck('id'))
            ->selectRaw('kelas_id, COUNT(*) as jumlah')
            ->groupBy('kelas_id')
            ->pluck('jumlah', 'kelas_id');
        return response()->json($kelas->map(function ($k) use ($hitung) {
            $k->jumlah_murid = (int) ($hitung[$k->id] ?? 0);
            return $k;
        }));
    }

    public function buatKelas(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $data = $request->validate([
            'nama_kelas' => ['required', 'string', 'max:255'],
            'tingkat' => ['nullable', 'integer', 'min:1', 'max:6'],
        ]);
        $kelas = Kelas::create([
            'guru_id' => $request->user()->id,
            'nama_kelas' => $data['nama_kelas'],
            'kode_kelas' => $this->kodeUnik(),
            'aktif' => true,
            'tingkat' => $data['tingkat'] ?? null,
        ]);
        if ($kelas->tingkat) {
            $this->salinTemplateTingkat($request->user()->id, (int) $kelas->tingkat);
        }
        return response()->json($kelas, 201);
    }

    public function kelasUpdate(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $kelas = $this->kelasMilikSaya($request, $id);
        if (!$kelas) {
            return response()->json(['pesan' => 'Kelas tidak ditemukan.'], 404);
        }
        $data = $request->validate([
            'nama_kelas' => ['sometimes', 'required', 'string', 'max:255'],
            'aktif' => ['sometimes', 'boolean'],
            'tingkat' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:6'],
        ]);
        // Kelas nonaktif ditolak gerbang publik (kode kelas mati)
        // tanpa menghapus data apa pun.
        $kelas->update($data);
        if (!empty($data['tingkat'])) {
            $this->salinTemplateTingkat($request->user()->id, (int) $data['tingkat']);
        }
        return response()->json($kelas);
    }

    // Promosi naik kelas: buat kelas baru, pindahkan semua murid
    // (id murid tetap, jadi riwayat hasil mainnya utuh), lalu
    // arsipkan kelas lama (aktif = false) tanpa menghapus data.
    public function kelasPromosi(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $kelas = $this->kelasMilikSaya($request, $id);
        if (!$kelas) {
            return response()->json(['pesan' => 'Kelas tidak ditemukan.'], 404);
        }
        $data = $request->validate([
            'nama_kelas' => ['required', 'string', 'max:255'],
            'tingkat' => ['nullable', 'integer', 'min:1', 'max:6'],
        ]);
        // Tingkat kelas baru: pilihan guru, atau tingkat lama + 1.
        $tingkatBaru = $data['tingkat'] ?? ($kelas->tingkat ? min(6, (int) $kelas->tingkat + 1) : null);
        $baru = \Illuminate\Support\Facades\DB::transaction(function () use ($request, $kelas, $data, $tingkatBaru) {
            $baru = Kelas::create([
                'guru_id' => $request->user()->id,
                'nama_kelas' => $data['nama_kelas'],
                'kode_kelas' => $this->kodeUnik(),
                'aktif' => true,
                'tingkat' => $tingkatBaru,
            ]);
            Murid::where('kelas_id', $kelas->id)->update(['kelas_id' => $baru->id]);
            $kelas->update(['aktif' => false]);
            return $baru;
        });
        // Naik kelas membuka salinan template tingkat berikutnya.
        if ($baru->tingkat) {
            $this->salinTemplateTingkat($request->user()->id, (int) $baru->tingkat);
        }
        return response()->json($baru, 201);
    }

    // --- Salinan template per guru per tingkat ---

    // Menyalin bab template satu tingkat (soal + materi) menjadi
    // bab milik guru, tepat sekali per (guru, tingkat). Penanda di
    // tabel salinan_template membuat pemanggilan ulang tidak
    // menggandakan dan tidak menghidupkan lagi salinan yang sudah
    // dihapus guru. Berkas materi dipakai bersama (nama berkas
    // sama); video tidak ikut. Mengembalikan jumlah bab disalin.
    private function salinTemplateTingkat(int $guruId, int $tingkat): int
    {
        if ($tingkat < 1 || $tingkat > 6) {
            return 0;
        }
        return \Illuminate\Support\Facades\DB::transaction(function () use ($guruId, $tingkat) {
            $sudah = \Illuminate\Support\Facades\DB::table('salinan_template')
                ->where('guru_id', $guruId)->where('tingkat', $tingkat)->exists();
            if ($sudah) {
                return 0;
            }
            \Illuminate\Support\Facades\DB::table('salinan_template')->insert([
                'guru_id' => $guruId,
                'tingkat' => $tingkat,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            $urutan = (Bab::where('pemilik_id', $guruId)
                ->where('kelas', $tingkat)->max('urutan') ?? -1) + 1;
            $jumlah = 0;
            $template = Bab::whereNull('pemilik_id')->where('kelas', $tingkat)
                ->orderBy('urutan')->orderBy('id')->get();
            foreach ($template as $sumber) {
                $salinan = Bab::create([
                    'pemilik_id' => $guruId,
                    'kelas' => $sumber->kelas,
                    'semester' => $sumber->semester,
                    'judul' => $sumber->judul,
                    'urutan' => $urutan++,
                    'kelas_id' => null,
                    'level' => $sumber->level,
                    'mode_jawab' => $sumber->mode_jawab,
                    'video_url' => null,
                    'terkunci' => false,
                    'sumber_template_id' => $sumber->id,
                ]);
                foreach (Soal::where('bab_id', $sumber->id)->orderBy('id')->get() as $soal) {
                    Soal::create([
                        'bab_id' => $salinan->id,
                        'kelas' => $soal->kelas,
                        'pertanyaan' => $soal->pertanyaan,
                        'media' => $soal->media,
                        'pilihan' => $soal->pilihan,
                        'jawaban_benar' => $soal->jawaban_benar,
                        'gambar' => $soal->gambar,
                    ]);
                }
                foreach (Materi::where('bab_id', $sumber->id)->orderBy('id')->get() as $m) {
                    Materi::create([
                        'bab_id' => $salinan->id,
                        'judul' => $m->judul,
                        'berkas' => $m->berkas,
                        'tipe' => $m->tipe,
                        'ukuran' => $m->ukuran,
                    ]);
                }
                $jumlah++;
            }
            return $jumlah;
        });
    }

    // Pemicu malas: tingkat semua kelas aktif guru ini dipastikan
    // sudah tersalin. Dipanggil saat daftar bab/bank dimuat, jadi
    // guru lama yang baru mengisi tingkat langsung mendapat
    // salinannya tanpa langkah tambahan.
    private function pastikanSalinanTemplate(int $guruId): void
    {
        $tingkat = Kelas::where('guru_id', $guruId)->where('aktif', true)
            ->whereNotNull('tingkat')->distinct()->pluck('tingkat');
        foreach ($tingkat as $t) {
            $this->salinTemplateTingkat($guruId, (int) $t);
        }
    }

    // Salin template satu tingkat sekarang juga (idempoten).
    public function salinTemplate(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $data = $request->validate([
            'tingkat' => ['required', 'integer', 'min:1', 'max:6'],
        ]);
        $jumlah = $this->salinTemplateTingkat($request->user()->id, (int) $data['tingkat']);
        return response()->json(['pesan' => 'Salinan template siap.', 'bab_disalin' => $jumlah]);
    }

    // Unggah gambar untuk media soal. Berkas disimpan di folder
    // publik media-soal (tanpa storage:link) dan yang dikembalikan
    // adalah path relatifnya; path itulah yang disimpan di soal.media.
    public function unggahMedia(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $data = $request->validate([
            'berkas' => ['required', 'file', 'mimes:jpg,jpeg,png,gif,webp', 'max:2048'],
        ]);
        $berkas = $data['berkas'];
        $nama = now()->format('YmdHis') . '-' . Str::random(8) . '.' . $berkas->getClientOriginalExtension();
        $berkas->move(public_path('media-soal'), $nama);
        $relatif = 'media-soal/' . $nama;
        return response()->json(['path' => $relatif, 'url' => url($relatif)], 201);
    }

    public function acakKode(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $data = $request->validate([
            'kelas_id' => ['required', 'integer'],
        ]);
        $kelas = Kelas::where('id', $data['kelas_id'])
            ->where('guru_id', $request->user()->id)
            ->first();
        if (!$kelas) {
            return response()->json(['pesan' => 'Kelas tidak ditemukan.'], 404);
        }
        $kelas->update(['kode_kelas' => $this->kodeUnik()]);
        return response()->json($kelas);
    }

    public function hapusKelas(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $kelas = $this->kelasMilikSaya($request, $id);
        if (!$kelas) {
            return response()->json(['pesan' => 'Kelas tidak ditemukan.'], 404);
        }
        // Murid dan hasil sesi kelas ini ikut terhapus (cascade di
        // database); bab khusus kelas ini menjadi bab umum.
        $kelas->delete();
        return response()->json(['pesan' => 'Kelas dihapus.']);
    }

    // Seluruh bab + soal milik guru dalam SATU balasan, supaya
    // penyegaran bank sesudah login / ubah data cukup 1 permintaan.
    public function bankSaya(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $this->pastikanSalinanTemplate($request->user()->id);
        $bab = Bab::where('pemilik_id', $request->user()->id)
            ->withCount(['soal', 'materi'])
            ->orderBy('kelas')
            ->orderBy('urutan')
            ->get();
        $soalPerBab = Soal::whereIn('bab_id', $bab->pluck('id'))
            ->get(['id', 'bab_id', 'kelas', 'pertanyaan', 'media', 'pilihan', 'jawaban_benar'])
            ->groupBy('bab_id');
        return response()->json($bab->map(fn ($b) => array_merge($b->toArray(), [
            'soal' => array_values(($soalPerBab[$b->id] ?? collect())->all()),
        ])));
    }

    // --- Bab milik guru ---

    public function babIndex(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $this->pastikanSalinanTemplate($request->user()->id);
        $bab = Bab::where('pemilik_id', $request->user()->id)
            ->withCount(['soal', 'materi'])
            ->orderBy('kelas')
            ->orderBy('urutan')
            ->get();
        return response()->json($bab);
    }

    public function babStore(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $data = $request->validate([
            'kelas' => ['required', 'integer', 'min:1', 'max:6'],
            'semester' => ['required', 'integer', 'min:1', 'max:2'],
            'judul' => ['required', 'string', 'max:255'],
            'kelas_id' => ['nullable', 'integer'],
            'level' => ['nullable', 'integer', 'min:1', 'max:3'],
            'mode_jawab' => ['nullable', 'string', 'in:ulang,sekali'],
            'video_url' => ['nullable', 'string', 'max:500'],
        ]);
        $kelasId = $data['kelas_id'] ?? null;
        if ($kelasId !== null && !$this->kelasMilikSaya($request, $kelasId)) {
            return response()->json(['pesan' => 'Kelas tidak ditemukan.'], 422);
        }
        $urutan = (Bab::where('pemilik_id', $request->user()->id)
            ->where('kelas', $data['kelas'])->max('urutan') ?? -1) + 1;
        $bab = Bab::create([
            'pemilik_id' => $request->user()->id,
            'kelas' => $data['kelas'],
            'semester' => $data['semester'],
            'judul' => $data['judul'],
            'urutan' => $urutan,
            'kelas_id' => $kelasId,
            'level' => $data['level'] ?? null,
            'mode_jawab' => $data['mode_jawab'] ?? null,
            'video_url' => $data['video_url'] ?? null,
        ]);
        return response()->json($bab, 201);
    }

    // Mesin salin bab + semua soalnya untuk pemilik baru. Gambar
    // media dan gambar pilihan tidak disalin berkasnya; soal salinan
    // menunjuk path yang sama dan pembersih berkas hanya menghapus
    // bila tak ada lagi pemakai.
    private function salinBab(Bab $sumber, int $pemilikId)
    {
        $urutan = (Bab::where('pemilik_id', $pemilikId)
            ->where('kelas', $sumber->kelas)->max('urutan') ?? -1) + 1;
        $salinan = Bab::create([
            'pemilik_id' => $pemilikId,
            'kelas' => $sumber->kelas,
            'semester' => $sumber->semester,
            'judul' => $sumber->judul . ' (Salinan)',
            'urutan' => $urutan,
            'kelas_id' => $sumber->kelas_id,
            'level' => $sumber->level,
            'mode_jawab' => $sumber->mode_jawab,
            'video_url' => $sumber->video_url,
            'terkunci' => false,
        ]);
        foreach (Soal::where('bab_id', $sumber->id)->orderBy('id')->get() as $s) {
            Soal::create([
                'bab_id' => $salinan->id,
                'kelas' => $s->kelas,
                'pertanyaan' => $s->pertanyaan,
                'media' => $s->media,
                'pilihan' => $s->pilihan,
                'jawaban_benar' => $s->jawaban_benar,
                'gambar' => $s->gambar,
            ]);
        }
        return $salinan;
    }

    public function babDuplikat(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $bab = $this->babSaya($request, $id);
        if (!$bab) {
            return response()->json(['pesan' => 'Bab tidak ditemukan.'], 404);
        }
        return response()->json($this->salinBab($bab, $request->user()->id), 201);
    }

    // Bab milik guru lain di sekolah yang sama, untuk dibagikan.
    public function babSekolah(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $saya = $request->user();
        $guruLain = User::where('sekolah_id', $saya->sekolah_id)
            ->where('role', 'guru')
            ->where('id', '!=', $saya->id)
            ->pluck('name', 'id');
        if ($guruLain->isEmpty()) {
            return response()->json([]);
        }
        $bab = Bab::whereIn('pemilik_id', $guruLain->keys())
            ->withCount(['soal', 'materi'])->orderBy('judul')->get();
        return response()->json($bab->map(fn ($b) => [
            'id' => $b->id,
            'judul' => $b->judul,
            'kelas' => $b->kelas,
            'semester' => $b->semester,
            'level' => $b->level,
            'soal_count' => $b->soal_count,
            'pemilik_nama' => $guruLain[$b->pemilik_id] ?? 'Guru lain',
        ]));
    }

    // Menyalin bab guru lain di sekolah yang sama ke akun ini.
    public function babSalin(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $saya = $request->user();
        $sumber = Bab::find($id);
        $pemilik = $sumber ? User::find($sumber->pemilik_id) : null;
        if (!$sumber || !$pemilik || $pemilik->role !== 'guru'
            || $pemilik->sekolah_id !== $saya->sekolah_id
            || $pemilik->id === $saya->id) {
            return response()->json(['pesan' => 'Bab tidak ditemukan.'], 404);
        }
        return response()->json($this->salinBab($sumber, $saya->id), 201);
    }

    public function babUpdate(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $bab = $this->babSaya($request, $id);
        if (!$bab) {
            return response()->json(['pesan' => 'Bab tidak ditemukan.'], 404);
        }
        $data = $request->validate([
            'kelas' => ['sometimes', 'integer', 'min:1', 'max:6'],
            'semester' => ['sometimes', 'integer', 'min:1', 'max:2'],
            'judul' => ['sometimes', 'string', 'max:255'],
            'terkunci' => ['sometimes', 'boolean'],
            'kelas_id' => ['sometimes', 'nullable', 'integer'],
            'level' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:3'],
            'mode_jawab' => ['sometimes', 'nullable', 'string', 'in:ulang,sekali'],
            'video_url' => ['sometimes', 'nullable', 'string', 'max:500'],
        ]);
        if (array_key_exists('kelas_id', $data) && $data['kelas_id'] !== null
            && !$this->kelasMilikSaya($request, $data['kelas_id'])) {
            return response()->json(['pesan' => 'Kelas tidak ditemukan.'], 422);
        }
        // Kalau bab pindah kelas, soal-soalnya ikut pindah kelas.
        if (isset($data['kelas']) && $data['kelas'] !== $bab->kelas) {
            Soal::where('bab_id', $bab->id)->update(['kelas' => $data['kelas']]);
        }
        $bab->update($data);
        return response()->json($bab);
    }

    // Menghapus berkas gambar unggahan (path media-soal/...) bila
    // sudah tidak dipakai soal mana pun. Media teks/emoji dan tautan
    // luar tidak disentuh. Dipanggil sesudah baris soal terhapus atau
    // medianya berganti, jadi pemeriksaan pemakaian membaca keadaan
    // terbaru.
    // Semua path gambar unggahan yang dirujuk satu soal: media
    // soal + pilihan jawaban yang berupa gambar.
    private function mediaDariSoal(Soal $soal): array
    {
        $daftar = [];
        if (is_string($soal->media) && $soal->media !== '') {
            $daftar[] = $soal->media;
        }
        foreach ((array) $soal->pilihan as $p) {
            if (is_string($p) && str_starts_with($p, 'media-soal/')) {
                $daftar[] = $p;
            }
        }
        return $daftar;
    }

    private function hapusBerkasMedia($media)
    {
        if (!is_string($media) || !str_starts_with($media, 'media-soal/')) {
            return;
        }
        $masihDipakai = Soal::where('media', $media)
            ->orWhere('pilihan', 'like', '%"' . $media . '"%')
            ->exists();
        if ($masihDipakai) {
            return;
        }
        $lokasi = public_path($media);
        if (is_file($lokasi)) {
            @unlink($lokasi);
        }
    }

    public function babDestroy(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $bab = $this->babSaya($request, $id);
        if (!$bab) {
            return response()->json(['pesan' => 'Bab tidak ditemukan.'], 404);
        }
        $mediaSoal = [];
        foreach (Soal::where('bab_id', $bab->id)->get() as $s) {
            foreach ($this->mediaDariSoal($s) as $m) {
                $mediaSoal[] = $m;
            }
        }
        Soal::where('bab_id', $bab->id)->delete();
        $berkasMateri = Materi::where('bab_id', $bab->id)->pluck('berkas');
        Materi::where('bab_id', $bab->id)->delete();
        $bab->delete();
        foreach (array_unique($mediaSoal) as $media) {
            $this->hapusBerkasMedia($media);
        }
        foreach ($berkasMateri as $namaBerkas) {
            // Berkas materi salinan template dipakai bersama dengan
            // template dan salinan guru lain: hanya hapus berkasnya
            // bila tidak ada lagi baris materi yang menunjuknya.
            if (Materi::where('berkas', $namaBerkas)->exists()) {
                continue;
            }
            $jalur = public_path('materi/' . $namaBerkas);
            if (is_file($jalur)) {
                @unlink($jalur);
            }
        }
        return response()->json(['pesan' => 'Bab dihapus.']);
    }

    // --- Materi bahan ajar per bab (poin 14/19 revisi dosen) ---

    public function materiIndex(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $bab = $this->babSaya($request, $id);
        if (!$bab) {
            return response()->json(['pesan' => 'Bab tidak ditemukan.'], 404);
        }
        $materi = Materi::where('bab_id', $bab->id)->orderBy('id')->get()
            ->map(fn ($m) => $m->bentuk());
        return response()->json($materi);
    }

    public function materiStore(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $bab = $this->babSaya($request, $id);
        if (!$bab) {
            return response()->json(['pesan' => 'Bab tidak ditemukan.'], 404);
        }
        $data = $request->validate([
            'judul' => ['required', 'string', 'max:255'],
            'berkas' => ['required', 'file', 'mimes:pdf,jpg,jpeg,png,webp,ppt,pptx', 'max:10240'],
        ]);
        $berkas = $data['berkas'];
        $ext = strtolower($berkas->getClientOriginalExtension());
        $tipe = $ext === 'pdf' ? 'pdf' : (in_array($ext, ['ppt', 'pptx'], true) ? 'lampiran' : 'gambar');
        $nama = now()->format('YmdHis') . '-' . Str::random(10) . '.' . $ext;
        $ukuran = $berkas->getSize();
        $berkas->move(public_path('materi'), $nama);
        $materi = Materi::create([
            'bab_id' => $bab->id,
            'judul' => $data['judul'],
            'berkas' => $nama,
            'tipe' => $tipe,
            'ukuran' => $ukuran ?: 0,
        ]);
        return response()->json($materi->bentuk(), 201);
    }

    public function materiDestroy(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $materi = Materi::where('id', $id)
            ->whereHas('bab', fn ($q) => $q->where('pemilik_id', $request->user()->id))
            ->first();
        if (!$materi) {
            return response()->json(['pesan' => 'Materi tidak ditemukan.'], 404);
        }
        $namaBerkas = $materi->berkas;
        $materi->delete();
        // Berkas bersama (salinan template): jangan hapus berkasnya
        // selama masih ada materi lain yang menunjuk nama yang sama.
        if (!Materi::where('berkas', $namaBerkas)->exists()) {
            $jalur = public_path('materi/' . $namaBerkas);
            if (is_file($jalur)) {
                @unlink($jalur);
            }
        }
        return response()->json(['pesan' => 'Materi dihapus.']);
    }


    // --- Cadangan data guru: unduh dan pulihkan ---

    // Satu berkas JSON berisi kelas (+murid), bab (+soal), dan
    // hasil main milik guru ini. Gambar soal tidak ikut di dalam
    // berkas; path-nya tercatat dan berkasnya hidup di folder
    // media-soal server.
    public function cadangan(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $user = $request->user();
        $kelas = Kelas::where('guru_id', $user->id)->orderBy('id')->get();
        $bab = Bab::where('pemilik_id', $user->id)->with(['soal', 'materi'])->orderBy('id')->get();
        $muridSemua = Murid::whereIn('kelas_id', $kelas->pluck('id'))->get();
        return response()->json([
            'aplikasi' => 'GagahEdu',
            'versi' => 1,
            'dibuat' => now()->toIso8601String(),
            'kelas' => $kelas->map(fn ($k) => [
                'nama_kelas' => $k->nama_kelas,
                'kode_kelas' => $k->kode_kelas,
                'aktif' => (bool) $k->aktif,
                // Aditif (audit 2026-12-12): tingkat + nomor absen
                // ikut dicadangkan; 'murid' daftar nama dipertahankan
                // supaya berkas tetap terbaca pemulih lama.
                'tingkat' => $k->tingkat,
                'murid' => $muridSemua->where('kelas_id', $k->id)->pluck('nama')->values(),
                'murid_detail' => $muridSemua->where('kelas_id', $k->id)->map(fn ($m) => [
                    'nama' => $m->nama,
                    'nomor_absen' => $m->nomor_absen,
                ])->values(),
            ])->values(),
            'bab' => $bab->map(fn ($b) => [
                'judul' => $b->judul,
                'kelas' => $b->kelas,
                'semester' => $b->semester,
                'kelas_nama' => $b->kelas_id ? optional($kelas->firstWhere('id', $b->kelas_id))->nama_kelas : null,
                'level' => $b->level,
                'mode_jawab' => $b->mode_jawab,
                'video_url' => $b->video_url,
                'terkunci' => (bool) $b->terkunci,
                'sumber_template_id' => $b->sumber_template_id,
                // Berkas materi tidak ikut (hidup di folder materi
                // server, sama seperti gambar soal); barisnya
                // dicatat supaya pulih menunjuk berkas yang sama.
                'materi' => $b->materi->map(fn ($m) => [
                    'judul' => $m->judul,
                    'berkas' => $m->berkas,
                    'tipe' => $m->tipe,
                    'ukuran' => $m->ukuran,
                ])->values(),
                'soal' => $b->soal->map(fn ($s) => [
                    'id' => $s->id,
                    'pertanyaan' => $s->pertanyaan,
                    'media' => $s->media,
                    'pilihan' => $s->pilihan,
                    'jawaban_benar' => $s->jawaban_benar,
                ])->values(),
            ])->values(),
            'hasil' => HasilSesi::whereIn('kelas_id', $kelas->pluck('id'))->orderBy('id')->get()->map(function ($h) use ($kelas, $muridSemua) {
                // Skor duel ikut; id lawan lama tidak bermakna di
                // data pulihan, jadi diganti namanya.
                $skor = is_array($h->skor) ? $h->skor : null;
                $kananNama = null;
                if ($skor && !empty($skor['murid_kanan_id'])) {
                    $kananNama = optional($muridSemua->firstWhere('id', $skor['murid_kanan_id']))->nama;
                    unset($skor['murid_kanan_id']);
                }
                return [
                'kelas_nama' => optional($kelas->firstWhere('id', $h->kelas_id))->nama_kelas,
                'murid_nama' => $h->murid_id ? optional($muridSemua->firstWhere('id', $h->murid_id))->nama : null,
                'murid_kanan_nama' => $kananNama,
                'bab_judul' => $h->bab_judul,
                'mode' => $h->mode,
                'permainan' => $h->permainan,
                'skor' => $skor,
                'jumlah_benar' => $h->jumlah_benar,
                'total_soal' => $h->total_soal,
                'detail' => $h->detail,
                'tanggal' => optional($h->created_at)->toIso8601String(),
                ];
            })->values(),
        ]);
    }

    // Memulihkan berkas cadangan sebagai data TAMBAHAN (tidak
    // menimpa apa pun): kelas dibuat ulang (kode dipertahankan
    // bila masih bebas), bab dan soal disalin, hasil disambungkan
    // ke kelas, murid, dan soal barunya lewat peta id.
    public function pulihkanCadangan(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $user = $request->user();
        $data = $request->input();
        if (($data['aplikasi'] ?? null) !== 'GagahEdu' || !is_array($data['kelas'] ?? null) || !is_array($data['bab'] ?? null)) {
            return response()->json(['pesan' => 'Berkas itu bukan cadangan GagahEdu.'], 422);
        }
        if (count($data['kelas']) > 100 || count($data['bab']) > 1000 || count($data['hasil'] ?? []) > 10000) {
            return response()->json(['pesan' => 'Isi cadangan terlalu besar.'], 422);
        }
        $petaKelas = [];
        $petaMurid = [];
        foreach ($data['kelas'] as $k) {
            if (!is_array($k) || empty($k['nama_kelas'])) {
                continue;
            }
            $kode = $k['kode_kelas'] ?? null;
            if (!$kode || Kelas::where('kode_kelas', $kode)->exists()) {
                $kode = $this->kodeUnik();
            }
            $tingkat = isset($k['tingkat']) && is_numeric($k['tingkat']) ? (int) $k['tingkat'] : null;
            $kelasBaru = Kelas::create([
                'guru_id' => $user->id,
                'nama_kelas' => $k['nama_kelas'],
                'kode_kelas' => $kode,
                'aktif' => $k['aktif'] ?? true,
                'tingkat' => ($tingkat >= 1 && $tingkat <= 6) ? $tingkat : null,
            ]);
            $petaKelas[$k['nama_kelas']] = $kelasBaru->id;
            $petaMurid[$k['nama_kelas']] = [];
            // Format baru membawa nomor absen; berkas lama hanya
            // daftar nama — keduanya diterima.
            $daftarMurid = is_array($k['murid_detail'] ?? null) && $k['murid_detail']
                ? array_map(fn ($m) => is_array($m)
                    ? ['nama' => $m['nama'] ?? '', 'nomor_absen' => $m['nomor_absen'] ?? null]
                    : ['nama' => $m, 'nomor_absen' => null], $k['murid_detail'])
                : array_map(fn ($nama) => ['nama' => $nama, 'nomor_absen' => null], $k['murid'] ?? []);
            foreach ($daftarMurid as $calon) {
                $nama = $calon['nama'];
                if (is_string($nama) && $nama !== '') {
                    $absen = isset($calon['nomor_absen']) && is_numeric($calon['nomor_absen']) ? (int) $calon['nomor_absen'] : null;
                    $m = Murid::create([
                        'kelas_id' => $kelasBaru->id,
                        'nama' => $nama,
                        'nomor_absen' => ($absen >= 1 && $absen <= 999) ? $absen : null,
                    ]);
                    $petaMurid[$k['nama_kelas']][$nama] = $m->id;
                }
            }
        }
        $petaSoal = [];
        $jumlahBab = 0;
        foreach ($data['bab'] as $b) {
            if (!is_array($b) || empty($b['judul'])) {
                continue;
            }
            $sumberTemplate = null;
            if (!empty($b['sumber_template_id']) && is_numeric($b['sumber_template_id'])) {
                $sumberTemplate = Bab::where('id', (int) $b['sumber_template_id'])
                    ->whereNull('pemilik_id')->exists() ? (int) $b['sumber_template_id'] : null;
            }
            $babBaru = Bab::create([
                'pemilik_id' => $user->id,
                'kelas' => (int) ($b['kelas'] ?? 1),
                'semester' => (int) ($b['semester'] ?? 1),
                'judul' => $b['judul'],
                'urutan' => $jumlahBab,
                'kelas_id' => !empty($b['kelas_nama']) ? ($petaKelas[$b['kelas_nama']] ?? null) : null,
                'level' => $b['level'] ?? null,
                'mode_jawab' => $b['mode_jawab'] ?? null,
                'video_url' => $b['video_url'] ?? null,
                'terkunci' => (bool) ($b['terkunci'] ?? false),
                'sumber_template_id' => $sumberTemplate,
            ]);
            $jumlahBab++;
            foreach (($b['materi'] ?? []) as $mt) {
                // Hanya nama berkas polos yang diterima (tanpa
                // jalur), menunjuk berkas yang sama di server.
                if (!is_array($mt) || empty($mt['berkas']) || basename($mt['berkas']) !== $mt['berkas']) {
                    continue;
                }
                Materi::create([
                    'bab_id' => $babBaru->id,
                    'judul' => $mt['judul'] ?? $mt['berkas'],
                    'berkas' => $mt['berkas'],
                    'tipe' => in_array($mt['tipe'] ?? '', ['pdf', 'gambar', 'lampiran'], true) ? $mt['tipe'] : 'lampiran',
                    'ukuran' => isset($mt['ukuran']) && is_numeric($mt['ukuran']) ? (int) $mt['ukuran'] : 0,
                ]);
            }
            foreach (($b['soal'] ?? []) as $s) {
                if (!is_array($s) || empty($s['pertanyaan']) || !is_array($s['pilihan'] ?? null)) {
                    continue;
                }
                $soalBaru = Soal::create([
                    'bab_id' => $babBaru->id,
                    'kelas' => $babBaru->kelas,
                    'pertanyaan' => $s['pertanyaan'],
                    'media' => $s['media'] ?? null,
                    'pilihan' => $s['pilihan'],
                    'jawaban_benar' => $s['jawaban_benar'] ?? '',
                    'gambar' => null,
                ]);
                if (isset($s['id'])) {
                    $petaSoal[$s['id']] = $soalBaru->id;
                }
            }
        }
        $jumlahHasil = 0;
        foreach (($data['hasil'] ?? []) as $h) {
            if (!is_array($h) || empty($h['kelas_nama']) || !isset($petaKelas[$h['kelas_nama']])) {
                continue;
            }
            $detail = null;
            if (is_array($h['detail'] ?? null)) {
                $detail = collect($h['detail'])
                    ->map(fn ($d) => isset($petaSoal[$d['s'] ?? 0])
                        ? ['s' => $petaSoal[$d['s']], 't' => $d['t'] ?? null, 'b' => (bool) ($d['b'] ?? false)]
                        : (!empty($d['t']) ? ['s' => null, 't' => $d['t'], 'b' => (bool) ($d['b'] ?? false)] : null))
                    ->filter()
                    ->values()
                    ->all();
            }
            $tanggal = $h['tanggal'] ?? now();
            $skor = is_array($h['skor'] ?? null) ? $h['skor'] : null;
            if ($skor && !empty($h['murid_kanan_nama']) && isset($petaMurid[$h['kelas_nama']][$h['murid_kanan_nama']])) {
                $skor['murid_kanan_id'] = $petaMurid[$h['kelas_nama']][$h['murid_kanan_nama']];
            }
            HasilSesi::forceCreate([
                'kelas_id' => $petaKelas[$h['kelas_nama']],
                'murid_id' => !empty($h['murid_nama']) ? ($petaMurid[$h['kelas_nama']][$h['murid_nama']] ?? null) : null,
                'bab_id' => null,
                'bab_judul' => $h['bab_judul'] ?? null,
                'mode' => $h['mode'] ?? 'kuis',
                'permainan' => $h['permainan'] ?? null,
                'skor' => $skor,
                'jumlah_benar' => (int) ($h['jumlah_benar'] ?? 0),
                'total_soal' => (int) ($h['total_soal'] ?? 0),
                'detail' => $detail,
                'created_at' => $tanggal,
                'updated_at' => $tanggal,
            ]);
            $jumlahHasil++;
        }
        return response()->json([
            'pesan' => 'Cadangan dipulihkan.',
            'kelas' => count($petaKelas),
            'bab' => $jumlahBab,
            'hasil' => $jumlahHasil,
        ]);
    }

    // --- Murid di dalam kelas milik guru ---

    public function muridIndex(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $kelas = $this->kelasMilikSaya($request, $request->integer('kelas'));
        if (!$kelas) {
            return response()->json(['pesan' => 'Kelas tidak ditemukan.'], 404);
        }
        $murid = Murid::where('kelas_id', $kelas->id)->orderByRaw('nomor_absen IS NULL, nomor_absen')->orderBy('nama')->get();
        $waliPerMurid = User::where('role', 'wali')
            ->whereIn('murid_id', $murid->pluck('id'))
            ->get(['id', 'name', 'email', 'murid_id'])
            ->keyBy('murid_id');
        return response()->json($murid->map(function ($m) use ($waliPerMurid) {
            $w = $waliPerMurid->get($m->id);
            return [
                'id' => $m->id,
                'kelas_id' => $m->kelas_id,
                'nama' => $m->nama,
                'nomor_absen' => $m->nomor_absen,
                'wali_nama' => $w?->name,
                'wali_email' => $w?->email,
            ];
        }));
    }

    public function muridStore(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $data = $request->validate([
            'kelas_id' => ['required', 'integer'],
            'nama' => ['required', 'string', 'max:60'],
            'nomor_absen' => ['nullable', 'integer', 'min:1', 'max:200'],
        ]);
        $kelas = $this->kelasMilikSaya($request, $data['kelas_id']);
        if (!$kelas) {
            return response()->json(['pesan' => 'Kelas tidak ditemukan.'], 404);
        }
        $murid = Murid::create(['kelas_id' => $kelas->id, 'nama' => $data['nama'], 'nomor_absen' => $data['nomor_absen'] ?? ((int) Murid::where('kelas_id', $kelas->id)->max('nomor_absen') + 1)]);
        return response()->json($murid, 201);
    }

    // Ubah nama dan/atau nomor absen seorang murid.
    public function muridUpdate(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $murid = Murid::whereIn('kelas_id', Kelas::where('guru_id', $request->user()->id)->pluck('id'))->find($id);
        if (!$murid) {
            return response()->json(['pesan' => 'Murid tidak ditemukan.'], 404);
        }
        $data = $request->validate([
            'nama' => ['sometimes', 'required', 'string', 'max:60'],
            'nomor_absen' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:200'],
        ]);
        $murid->update($data);
        return response()->json($murid);
    }

    // Samakan nomor absen dengan urutan abjad nama (bawaan daftar
    // hadir kelas): semua murid di kelas dinomori ulang 1..N urut
    // nama. Nomor yang pernah diubah guru ikut ditimpa.
    public function kelasSamakanAbsen(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $kelas = $this->kelasMilikSaya($request, $id);
        if (!$kelas) {
            return response()->json(['pesan' => 'Kelas tidak ditemukan.'], 404);
        }
        $murid = Murid::where('kelas_id', $kelas->id)->orderBy('nama')->get();
        $nomor = 0;
        foreach ($murid as $m) {
            $nomor++;
            if ($m->nomor_absen !== $nomor) {
                $m->update(['nomor_absen' => $nomor]);
            }
        }
        return response()->json(['pesan' => 'Nomor absen disamakan dengan urutan abjad.', 'jumlah' => $murid->count()]);
    }

    // Tambah banyak murid sekaligus dari daftar nama (untuk
    // rombongan baru di awal tahun ajaran; nama kosong dilewati).
    public function muridMassal(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $data = $request->validate([
            'kelas_id' => ['required', 'integer'],
            'nama' => ['required', 'array', 'min:1', 'max:100'],
            'nama.*' => ['string', 'max:60'],
        ]);
        $kelas = $this->kelasMilikSaya($request, $data['kelas_id']);
        if (!$kelas) {
            return response()->json(['pesan' => 'Kelas tidak ditemukan.'], 404);
        }
        $namaBersih = [];
        foreach ($data['nama'] as $nama) {
            $nama = trim($nama);
            if ($nama !== '') {
                $namaBersih[] = $nama;
            }
        }
        sort($namaBersih, SORT_NATURAL | SORT_FLAG_CASE);
        $nomor = (int) Murid::where('kelas_id', $kelas->id)->max('nomor_absen');
        $dibuat = [];
        foreach ($namaBersih as $nama) {
            $nomor++;
            $dibuat[] = Murid::create(['kelas_id' => $kelas->id, 'nama' => $nama, 'nomor_absen' => $nomor]);
        }
        return response()->json($dibuat, 201);
    }

    public function muridDestroy(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $murid = Murid::find($id);
        if (!$murid || !$this->kelasMilikSaya($request, $murid->kelas_id)) {
            return response()->json(['pesan' => 'Murid tidak ditemukan.'], 404);
        }
        User::where('murid_id', $murid->id)->where('role', 'wali')->delete();
        $murid->delete();
        return response()->json(['pesan' => 'Murid dihapus.']);
    }

    // --- Akun wali murid (satu akun untuk satu murid) ---

    public function waliStore(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $murid = Murid::find($id);
        if (!$murid || !$this->kelasMilikSaya($request, $murid->kelas_id)) {
            return response()->json(['pesan' => 'Murid tidak ditemukan.'], 404);
        }
        if (User::where('murid_id', $murid->id)->where('role', 'wali')->exists()) {
            return response()->json(['pesan' => 'Murid ini sudah punya akun wali.'], 422);
        }
        $data = $request->validate([
            'name' => ['required', 'string', 'max:60'],
            'email' => ['required', 'email', 'max:120', 'unique:users,email'],
            'password' => ['required', 'string', 'min:6', 'max:72'],
        ]);
        $wali = User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'password' => Hash::make($data['password']),
            'role' => 'wali',
            'sekolah_id' => $request->user()->sekolah_id,
            'murid_id' => $murid->id,
        ]);
        return response()->json(['id' => $wali->id, 'name' => $wali->name, 'email' => $wali->email], 201);
    }

    // Impor wali massal dari CSV (satu kelas): tiap baris dicocokkan
    // ke murid di kelas itu berdasarkan nama. Baris yang gagal tidak
    // menggagalkan baris lain; hasilnya dilaporkan per baris.
    public function waliMassal(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $data = $request->validate([
            'kelas_id' => ['required', 'integer'],
            'baris' => ['required', 'array', 'max:200'],
            'baris.*.murid' => ['nullable', 'string', 'max:80'],
            'baris.*.wali' => ['nullable', 'string', 'max:60'],
            'baris.*.email' => ['nullable', 'string', 'max:120'],
            'baris.*.password' => ['nullable', 'string', 'max:72'],
        ]);
        $kelas = $this->kelasMilikSaya($request, $data['kelas_id']);
        if (!$kelas) {
            return response()->json(['pesan' => 'Kelas tidak ditemukan.'], 404);
        }
        $muridPerNama = Murid::where('kelas_id', $kelas->id)->get()
            ->keyBy(fn ($m) => mb_strtolower(trim($m->nama)));
        $sudahAdaWali = User::where('role', 'wali')
            ->whereIn('murid_id', $muridPerNama->pluck('id'))
            ->pluck('murid_id')->flip();
        $emailTerpakai = User::pluck('email')->map(fn ($e) => mb_strtolower($e))->flip();
        $dibuat = 0;
        $gagal = [];
        foreach ($data['baris'] as $i => $b) {
            $namaMurid = trim($b['murid'] ?? '');
            $namaWali = trim($b['wali'] ?? '');
            $email = trim($b['email'] ?? '');
            $sandi = $b['password'] ?? '';
            $alasan = null;
            $murid = $namaMurid !== '' ? $muridPerNama->get(mb_strtolower($namaMurid)) : null;
            if (!$murid) {
                $alasan = 'Murid tidak ditemukan di kelas ini.';
            } elseif ($sudahAdaWali->has($murid->id)) {
                $alasan = 'Murid ini sudah punya akun wali.';
            } elseif ($namaWali === '' || $email === '' || $sandi === '') {
                $alasan = 'Nama wali, email, dan kata sandi wajib diisi.';
            } elseif (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                $alasan = 'Email wali tidak sah.';
            } elseif (mb_strlen($sandi) < 6) {
                $alasan = 'Kata sandi minimal 6 karakter.';
            } elseif ($emailTerpakai->has(mb_strtolower($email))) {
                $alasan = 'Email sudah dipakai akun lain.';
            }
            if ($alasan) {
                $gagal[] = ['baris' => $i + 1, 'murid' => $namaMurid, 'alasan' => $alasan];
                continue;
            }
            User::create([
                'name' => $namaWali,
                'email' => $email,
                'password' => Hash::make($sandi),
                'role' => 'wali',
                'sekolah_id' => $request->user()->sekolah_id,
                'murid_id' => $murid->id,
            ]);
            $sudahAdaWali->put($murid->id, true);
            $emailTerpakai->put(mb_strtolower($email), true);
            $dibuat++;
        }
        return response()->json(['dibuat' => $dibuat, 'gagal' => $gagal]);
    }

    public function waliDestroy(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $murid = Murid::find($id);
        if (!$murid || !$this->kelasMilikSaya($request, $murid->kelas_id)) {
            return response()->json(['pesan' => 'Murid tidak ditemukan.'], 404);
        }
        User::where('murid_id', $murid->id)->where('role', 'wali')->delete();
        return response()->json(['pesan' => 'Akun wali dicabut.']);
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

    // Reset kata sandi akun wali milik murid di kelas guru ini.
    // Sandi sementara dibuatkan sistem, dikembalikan SATU KALI dalam
    // balasan ini, dan semua sesi masuk wali itu dicabut.
    public function waliResetSandi(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $murid = Murid::find($id);
        if (!$murid || !$this->kelasMilikSaya($request, $murid->kelas_id)) {
            return response()->json(['pesan' => 'Murid tidak ditemukan.'], 404);
        }
        $wali = User::where('murid_id', $murid->id)->where('role', 'wali')->first();
        if (!$wali) {
            return response()->json(['pesan' => 'Murid ini belum punya akun wali.'], 404);
        }
        $sandi = $this->sandiSementara();
        $wali->password = Hash::make($sandi);
        $wali->save();
        $wali->tokens()->delete();
        return response()->json(['sandi_sementara' => $sandi, 'nama' => $wali->name]);
    }

    // --- Soal di dalam bab milik guru ---

    public function soalIndex(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $bab = $this->babSaya($request, $request->integer('bab'));
        if (!$bab) {
            return response()->json(['pesan' => 'Bab tidak ditemukan.'], 404);
        }
        return response()->json(
            Soal::where('bab_id', $bab->id)->orderBy('id')->get()
        );
    }

    private function validasiSoal(Request $request)
    {
        // Batas sama dengan form/impor frontend (pertanyaan 150,
        // pilihan 40, media 80) supaya soal raksasa dari API
        // langsung tidak meluap di papan soal.
        $data = $request->validate([
            'pertanyaan' => ['required', 'string', 'max:150'],
            'media' => ['nullable', 'string', 'max:80'],
            'pilihan' => ['required', 'array', 'min:2', 'max:6'],
            'pilihan.*' => ['required', 'string', 'max:40'],
            'jawaban_benar' => ['required', 'string', 'max:40'],
        ]);
        $pilihanBersih = array_map(fn ($p) => trim($p), $data['pilihan']);
        if (count($pilihanBersih) !== count(array_unique($pilihanBersih))) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'pilihan' => 'Pilihan jawaban tidak boleh sama.',
            ]);
        }
        return $data;
    }

    public function soalStore(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $bab = $this->babSaya($request, $request->integer('bab_id'));
        if (!$bab) {
            return response()->json(['pesan' => 'Bab tidak ditemukan.'], 404);
        }
        $data = $this->validasiSoal($request);
        if (!in_array($data['jawaban_benar'], $data['pilihan'], true)) {
            return response()->json(['pesan' => 'Jawaban benar harus salah satu dari pilihan.'], 422);
        }
        $soal = Soal::create([
            'bab_id' => $bab->id,
            'kelas' => $bab->kelas,
            'pertanyaan' => $data['pertanyaan'],
            'media' => $data['media'] ?? null,
            'pilihan' => $data['pilihan'],
            'jawaban_benar' => $data['jawaban_benar'],
        ]);
        return response()->json($soal, 201);
    }

    public function soalUpdate(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $soal = Soal::find($id);
        if (!$soal || !$this->babSaya($request, $soal->bab_id)) {
            return response()->json(['pesan' => 'Soal tidak ditemukan.'], 404);
        }
        $data = $this->validasiSoal($request);
        if (!in_array($data['jawaban_benar'], $data['pilihan'], true)) {
            return response()->json(['pesan' => 'Jawaban benar harus salah satu dari pilihan.'], 422);
        }
        $mediaLama = $this->mediaDariSoal($soal);
        $soal->update($data);
        $mediaBaru = $this->mediaDariSoal($soal->fresh());
        foreach (array_diff($mediaLama, $mediaBaru) as $media) {
            $this->hapusBerkasMedia($media);
        }
        return response()->json($soal);
    }

    public function soalDestroy(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $soal = Soal::find($id);
        if (!$soal || !$this->babSaya($request, $soal->bab_id)) {
            return response()->json(['pesan' => 'Soal tidak ditemukan.'], 404);
        }
        $mediaSoal = $this->mediaDariSoal($soal);
        $soal->delete();
        foreach ($mediaSoal as $media) {
            $this->hapusBerkasMedia($media);
        }
        return response()->json(['pesan' => 'Soal dihapus.']);
    }

    // --- Rekap hasil main kelas-kelas guru ini ---

    // Statistik per soal dari rincian (detail) sesi-sesi terakhir:
    // soal diurutkan dari yang paling jarang dijawab benar.
    private function statistikSoal($kelasIds, $babId = null, $muridId = null)
    {
        $query = HasilSesi::whereIn('kelas_id', $kelasIds)->whereNotNull('detail');
        if ($babId !== null) {
            $query->where('bab_id', $babId);
        }
        if ($muridId !== null) {
            $query->where('murid_id', $muridId);
        }
        $sesi = $query->orderByDesc('id')->limit(500)->get(['bab_id', 'detail']);

        $stat = [];
        foreach ($sesi as $h) {
            foreach ((array) $h->detail as $d) {
                $sid = (int) ($d['s'] ?? 0);
                if (!$sid) {
                    continue;
                }
                if (!isset($stat[$sid])) {
                    $stat[$sid] = ['percobaan' => 0, 'benar' => 0];
                }
                $stat[$sid]['percobaan']++;
                if (!empty($d['b'])) {
                    $stat[$sid]['benar']++;
                }
            }
        }
        if (!$stat) {
            return [];
        }

        $soal = Soal::whereIn('id', array_keys($stat))
            ->get(['id', 'pertanyaan', 'bab_id'])
            ->keyBy('id');
        $judulBab = Bab::whereIn('id', $soal->pluck('bab_id')->filter()->unique())
            ->pluck('judul', 'id');

        $daftar = [];
        foreach ($stat as $sid => $s) {
            $so = $soal[$sid] ?? null;
            $daftar[] = [
                'soal_id' => $sid,
                'pertanyaan' => $so ? $so->pertanyaan : 'Soal sudah dihapus',
                'bab' => $so && $so->bab_id ? ($judulBab[$so->bab_id] ?? null) : null,
                'percobaan' => $s['percobaan'],
                'benar' => $s['benar'],
                'persen' => $s['percobaan'] > 0 ? (int) round($s['benar'] / $s['percobaan'] * 100) : 0,
            ];
        }
        usort($daftar, fn ($a, $b) => $a['persen'] <=> $b['persen'] ?: $b['percobaan'] <=> $a['percobaan']);
        return $daftar;
    }

    public function rekap(Request $request)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }

        $kelas = Kelas::where('guru_id', $request->user()->id)->get(['id', 'nama_kelas']);
        $kelasIds = $kelas->pluck('id');
        $namaKelas = $kelas->pluck('nama_kelas', 'id');

        $baris = HasilSesi::whereIn('kelas_id', $kelasIds)
            ->orderByDesc('id')
            ->limit(50)
            ->get();

        $judulBab = Bab::whereIn('id', $baris->pluck('bab_id')->filter()->unique())
            ->pluck('judul', 'id');

        $idKanan = $baris->map(fn ($h) => $h->skor['murid_kanan_id'] ?? null)->filter()->unique();
        $namaMurid = Murid::whereIn('id', $baris->pluck('murid_id')->filter()->unique()->merge($idKanan))
            ->pluck('nama', 'id');

        $terbaru = $baris->map(fn ($h) => [
            'id' => $h->id,
            'tanggal' => $h->created_at,
            'kelas_id' => $h->kelas_id,
            'kelas' => $namaKelas[$h->kelas_id] ?? '',
            'murid_id' => $h->murid_id,
            'murid' => $h->murid_id ? ($namaMurid[$h->murid_id] ?? null) : null,
            'lawan' => ($h->skor['murid_kanan_id'] ?? null) ? ($namaMurid[$h->skor['murid_kanan_id']] ?? null) : null,
            'bab_id' => $h->bab_id,
            'bab' => $h->bab_judul ?? ($h->bab_id ? ($judulBab[$h->bab_id] ?? null) : null),
            'mode' => $h->mode,
            'permainan' => $h->permainan,
            'skor' => $h->skor,
            'jumlah_benar' => $h->jumlah_benar,
            'total_soal' => $h->total_soal,
        ]);

        // Dikelompokkan menurut judul beku: sesi dari bab yang sudah
        // dihapus tetap terhitung dengan nama bab aslinya, bukan
        // tercampur ke Campuran.
        $agregat = HasilSesi::whereIn('kelas_id', $kelasIds)
            ->where('mode', 'kuis')
            ->selectRaw('bab_judul, MAX(bab_id) as bab_id, COUNT(*) as sesi, SUM(jumlah_benar) as benar, SUM(total_soal) as total')
            ->groupBy('bab_judul')
            ->get();

        $judulSemua = Bab::whereIn('id', $agregat->pluck('bab_id')->filter()->unique())
            ->pluck('judul', 'id');

        $ringkasan = $agregat->map(fn ($a) => [
            'bab_id' => $a->bab_id ? (int) $a->bab_id : null,
            'bab' => $a->bab_judul ?? ($a->bab_id ? ($judulSemua[$a->bab_id] ?? null) : null),
            'sesi' => (int) $a->sesi,
            'benar' => (int) $a->benar,
            'total' => (int) $a->total,
            'persen' => $a->total > 0 ? (int) round($a->benar / $a->total * 100) : 0,
        ])->sortBy('persen')->values();

        // Soal yang paling sering salah di semua bab (minimal pernah
        // dicoba 2 kali supaya bukan kesimpulan dari satu sesi).
        $soalSulit = array_slice(
            array_values(array_filter(
                $this->statistikSoal($kelasIds),
                fn ($s) => $s['percobaan'] >= 2
            )),
            0,
            8
        );

        // Rincian per soal untuk satu bab, hanya bila diminta (?bab=id).
        $perSoal = null;
        if ($request->filled('bab')) {
            $babId = $request->integer('bab');
            $bab = Bab::find($babId);
            $perSoal = [
                'bab_id' => $babId,
                'judul' => $bab ? $bab->judul : null,
                'daftar' => $this->statistikSoal($kelasIds, $babId),
            ];
        }

        // Hasil per siswa: sesi yang menempel ke nama murid,
        // diurutkan dari persen benar terendah.
        // Hanya sesi dari masa kelas murid saat ini yang dihitung:
        // sesudah naik kelas, angka peringkat dan ringkasan siswa
        // tidak tercampur dengan masa kelas sebelumnya.
        $agregatSiswa = HasilSesi::whereIn('hasil_sesi.kelas_id', $kelasIds)
            ->join('murid', 'murid.id', '=', 'hasil_sesi.murid_id')
            ->whereColumn('hasil_sesi.kelas_id', 'murid.kelas_id')
            ->whereIn('hasil_sesi.mode', ['kuis', 'interaktif', 'kedai', 'benda'])
            ->whereNotNull('hasil_sesi.murid_id')
            ->selectRaw('hasil_sesi.murid_id as murid_id, COUNT(*) as sesi, SUM(hasil_sesi.jumlah_benar) as benar, SUM(hasil_sesi.total_soal) as total')
            ->groupBy('hasil_sesi.murid_id')
            ->get();

        $muridSemua = Murid::whereIn('id', $agregatSiswa->pluck('murid_id')->unique())
            ->get(['id', 'nama', 'kelas_id'])
            ->keyBy('id');

        $perSiswa = $agregatSiswa->map(function ($a) use ($muridSemua, $namaKelas) {
            $m = $muridSemua[$a->murid_id] ?? null;
            return [
                'murid_id' => (int) $a->murid_id,
                'nama' => $m ? $m->nama : 'Murid terhapus',
                'kelas' => $m ? ($namaKelas[$m->kelas_id] ?? '') : '',
                'sesi' => (int) $a->sesi,
                'benar' => (int) $a->benar,
                'total' => (int) $a->total,
                'persen' => $a->total > 0 ? (int) round($a->benar / $a->total * 100) : 0,
            ];
        })->sortBy('persen')->values();

        // Rincian satu murid, hanya bila diminta (?murid=id): soal
        // yang paling sering ia jawab salah + sesi-sesi miliknya.
        // Data inilah yang nanti dibaca halaman wali murid.
        $perMurid = null;
        if ($request->filled('murid')) {
            $muridId = $request->integer('murid');
            $murid = Murid::find($muridId);
            $sesiMurid = HasilSesi::whereIn('kelas_id', $kelasIds)
                ->where(function ($q) use ($muridId) {
                    $q->where('murid_id', $muridId)
                        ->orWhere('skor->murid_kanan_id', $muridId);
                })
                ->orderByDesc('id')
                ->limit(200)
                ->get();
            $namaSesiMurid = Murid::whereIn('id', $sesiMurid->pluck('murid_id')->filter()->unique()
                ->merge($sesiMurid->map(fn ($h) => $h->skor['murid_kanan_id'] ?? null)->filter()->unique()))
                ->pluck('nama', 'id');
            $judulBabMurid = Bab::whereIn('id', $sesiMurid->pluck('bab_id')->filter()->unique())
                ->pluck('judul', 'id');
            $semesterBabMurid = Bab::whereIn('id', $sesiMurid->pluck('bab_id')->filter()->unique())
                ->pluck('semester', 'id');
            // Teks soal untuk rincian per sesi: soal mana saja yang
            // dijawab anak pada tiap sesi dan hasil percobaan
            // pertamanya. Soal yang sudah dihapus teksnya kosong.
            $idSoalSesi = $sesiMurid
                ->flatMap(fn ($h) => collect($h->detail ?? [])->pluck('s'))
                ->unique()
                ->filter();
            $soalSesi = Soal::whereIn('id', $idSoalSesi)
                ->get(['id', 'bab_id', 'pertanyaan'])
                ->keyBy('id');
            $babSoalSesi = Bab::whereIn('id', $soalSesi->pluck('bab_id')->filter()->unique())
                ->pluck('judul', 'id');
            $perMurid = [
                'murid_id' => $muridId,
                'kelas_id' => $murid ? $murid->kelas_id : null,
                'nama' => $murid ? $murid->nama : null,
                'kelas' => $murid ? ($namaKelas[$murid->kelas_id] ?? '') : '',
                'daftar' => $this->statistikSoal($murid ? [$murid->kelas_id] : $kelasIds, null, $muridId),
                'sesi' => $sesiMurid->map(fn ($h) => [
                    'id' => $h->id,
                    'kelas_id' => $h->kelas_id,
                    'kelas' => $namaKelas[$h->kelas_id] ?? '',
                    'tanggal' => $h->created_at,
                    'bab' => $h->bab_judul ?? ($h->bab_id ? ($judulBabMurid[$h->bab_id] ?? null) : null),
                    'semester' => $h->bab_id ? ($semesterBabMurid[$h->bab_id] ?? null) : null,
                    'mode' => $h->mode,
                    'permainan' => $h->permainan,
                    'skor' => $h->skor,
                    'murid_id' => $h->murid_id,
                    'murid' => $h->murid_id ? ($namaSesiMurid[$h->murid_id] ?? null) : null,
                    'lawan' => ($h->skor['murid_kanan_id'] ?? null) ? ($namaSesiMurid[$h->skor['murid_kanan_id']] ?? null) : null,
                    'jumlah_benar' => $h->jumlah_benar,
                    'total_soal' => $h->total_soal,
                    'rincian' => collect($h->detail ?? [])->map(function ($d) use ($soalSesi, $babSoalSesi) {
                        $so = $soalSesi[$d['s']] ?? null;
                        return [
                            'pertanyaan' => ($d['t'] ?? null) ?: ($so ? $so->pertanyaan : null),
                            'bab' => $so ? ($babSoalSesi[$so->bab_id] ?? null) : null,
                            'benar' => (bool) ($d['b'] ?? false),
                        ];
                    })->values(),
                ]),
            ];
        }

        return response()->json([
            'terbaru' => $terbaru,
            'ringkasan' => $ringkasan,
            'soalSulit' => $soalSulit,
            'perSoal' => $perSoal,
            'perSiswa' => $perSiswa,
            'perMurid' => $perMurid,
        ]);
    }

    // Hapus satu sesi hasil main (mis. sesi percobaan guru).
    public function hasilDestroy(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $hasil = HasilSesi::find($id);
        if (!$hasil || !$this->kelasMilikSaya($request, $hasil->kelas_id)) {
            return response()->json(['pesan' => 'Sesi tidak ditemukan.'], 404);
        }
        $hasil->delete();
        return response()->json(['pesan' => 'Sesi dihapus.']);
    }

    // Ubah nama pemilik sesi: menempelkan sesi ke murid lain di
    // kelas yang sama, atau melepasnya jadi sesi kelas (kosong).
    public function hasilUbahMurid(Request $request, int $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $hasil = HasilSesi::find($id);
        if (!$hasil || !$this->kelasMilikSaya($request, $hasil->kelas_id)) {
            return response()->json(['pesan' => 'Sesi tidak ditemukan.'], 404);
        }
        $data = $request->validate([
            'murid_id' => ['nullable', 'integer'],
        ]);
        $muridId = $data['murid_id'] ?? null;
        if ($muridId !== null) {
            $murid = Murid::where('id', $muridId)
                ->where('kelas_id', $hasil->kelas_id)
                ->first();
            if (!$murid) {
                return response()->json(['pesan' => 'Murid tidak ditemukan di kelas sesi ini.'], 422);
            }
        }
        $hasil->update(['murid_id' => $muridId]);
        return response()->json(['pesan' => 'Nama sesi diperbarui.']);
    }

    // --- Absensi ---

    public function absensiIndex(Request $request, $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $kelas = $this->kelasMilikSaya($request, $id);
        if (!$kelas) {
            return response()->json(['pesan' => 'Kelas tidak ditemukan.'], 404);
        }
        $tanggal = $request->query('tanggal');
        if (!$tanggal || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $tanggal)) {
            $tanggal = now()->toDateString();
        }
        $catatan = Absensi::where('kelas_id', $kelas->id)
            ->whereDate('tanggal', $tanggal)
            ->pluck('status', 'murid_id');
        return response()->json(['tanggal' => $tanggal, 'catatan' => $catatan]);
    }

    public function absensiSimpan(Request $request, $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $kelas = $this->kelasMilikSaya($request, $id);
        if (!$kelas) {
            return response()->json(['pesan' => 'Kelas tidak ditemukan.'], 404);
        }
        $data = $request->validate([
            'tanggal' => ['required', 'date_format:Y-m-d'],
            'catatan' => ['required', 'array'],
            'catatan.*.murid_id' => ['required', 'integer'],
            'catatan.*.status' => ['required', 'in:hadir,izin,sakit,alpa'],
        ]);
        $muridSah = Murid::where('kelas_id', $kelas->id)->pluck('id')->flip();
        $tersimpan = 0;
        foreach ($data['catatan'] as $c) {
            if (!isset($muridSah[$c['murid_id']])) {
                continue;
            }
            Absensi::updateOrCreate(
                ['kelas_id' => $kelas->id, 'murid_id' => $c['murid_id'], 'tanggal' => $data['tanggal']],
                ['status' => $c['status']]
            );
            $tersimpan++;
        }
        return response()->json(['pesan' => 'Absensi tersimpan.', 'tersimpan' => $tersimpan]);
    }

    public function absensiRekap(Request $request, $id)
    {
        if ($e = $this->gerbang($request)) {
            return $e;
        }
        $kelas = $this->kelasMilikSaya($request, $id);
        if (!$kelas) {
            return response()->json(['pesan' => 'Kelas tidak ditemukan.'], 404);
        }
        $pola = '/^\d{4}-\d{2}-\d{2}$/';
        $dari = $request->query('dari');
        $sampai = $request->query('sampai');
        if (!$dari || !preg_match($pola, $dari) || !$sampai || !preg_match($pola, $sampai)) {
            $dari = now()->startOfMonth()->toDateString();
            $sampai = now()->endOfMonth()->toDateString();
        }
        $baris = Absensi::where('kelas_id', $kelas->id)
            ->whereBetween('tanggal', [$dari, $sampai])
            ->selectRaw('murid_id, status, COUNT(*) as jumlah')
            ->groupBy('murid_id', 'status')
            ->get();
        $rekap = [];
        foreach ($baris as $b) {
            $rekap[$b->murid_id] ??= ['murid_id' => $b->murid_id, 'hadir' => 0, 'izin' => 0, 'sakit' => 0, 'alpa' => 0];
            $rekap[$b->murid_id][$b->status] = (int) $b->jumlah;
        }
        $hari = Absensi::where('kelas_id', $kelas->id)
            ->whereBetween('tanggal', [$dari, $sampai])
            ->distinct()
            ->count('tanggal');
        return response()->json(['dari' => $dari, 'sampai' => $sampai, 'hari_tercatat' => $hari, 'rekap' => array_values($rekap)]);
    }
}
