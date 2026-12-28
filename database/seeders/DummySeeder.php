<?php

namespace Database\Seeders;

use App\Models\Bab;
use App\Models\HasilSesi;
use App\Models\Kelas;
use App\Models\Murid;
use App\Models\Soal;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Data contoh untuk melihat dashboard guru dalam keadaan ramai.
 *
 * Semua data contoh tinggal di satu kelas baru bernama persis
 * "Kelas Contoh" milik guru pertama. Membersihkannya cukup hapus
 * kelas itu dari dashboard guru — murid dan seluruh sesinya ikut
 * terhapus (cascade), data asli tidak tersentuh sama sekali.
 *
 * Jalankan: php artisan db:seed --class=DummySeeder
 */
class DummySeeder extends Seeder
{
    // Kekuatan tiap anak (peluang benar di percobaan pertama),
    // supaya roster dan analisis terlihat beragam: ada yang kuat,
    // ada yang lemah, ada yang di tengah.
    private array $profil = [
        'Ani' => 0.95,
        'Bima' => 0.85,
        'Citra' => 0.75,
        'Dodi' => 0.65,
        'Eka' => 0.55,
        'Fajar' => 0.45,
        'Gita' => 0.80,
        'Hadi' => 0.35,
    ];

    // Acak deterministik (LCG): hasil seed selalu sama persis
    // di setiap komputer, tidak berubah-ubah antar pemasangan.
    private int $benih = 20261129;

    private function acak(): float
    {
        $this->benih = ($this->benih * 1103515245 + 12345) % 2147483648;
        return $this->benih / 2147483648;
    }

    public function run(): void
    {
        $guru = User::where('role', 'guru')->orderBy('id')->first();
        if (!$guru) {
            $this->command->warn('Tidak ada akun guru. DummySeeder dilewati.');
            return;
        }

        if (Kelas::where('guru_id', $guru->id)->where('nama_kelas', 'Kelas Contoh')->exists()) {
            $this->command->warn('"Kelas Contoh" sudah ada untuk guru ini. Hapus dulu kelasnya bila ingin mengisi ulang.');
            return;
        }

        // Bab berisi soal untuk dimainkan: bab guru didahulukan,
        // lalu bab template; diusahakan ada semester 1 dan 2
        // supaya saringan semester di Hasil Pekerjaan terlihat.
        $babBerisi = Soal::selectRaw('bab_id, COUNT(*) as c')
            ->groupBy('bab_id')
            ->having('c', '>=', 2)
            ->pluck('bab_id');
        $babCalon = Bab::whereIn('id', $babBerisi)
            ->orderByRaw('pemilik_id IS NULL')
            ->orderBy('id')
            ->get();
        $babPilihan = collect();
        foreach ([1, 2] as $sem) {
            $satu = $babCalon->where('semester', $sem)->first();
            if ($satu) {
                $babPilihan->push($satu);
            }
        }
        foreach ($babCalon as $b) {
            if ($babPilihan->count() >= 3) {
                break;
            }
            if (!$babPilihan->contains('id', $b->id)) {
                $babPilihan->push($b);
            }
        }
        if ($babPilihan->isEmpty()) {
            $this->command->warn('Tidak ada bab berisi minimal 2 soal. DummySeeder dilewati.');
            return;
        }

        // Kelas contoh dengan kode unik.
        do {
            $kode = (string) random_int(1000, 9999);
        } while (Kelas::where('kode_kelas', $kode)->exists());

        $kelas = Kelas::create([
            'guru_id' => $guru->id,
            'nama_kelas' => 'Kelas Contoh',
            'kode_kelas' => $kode,
            'aktif' => true,
        ]);

        $totalSesi = 0;
        foreach ($this->profil as $nama => $kuat) {
            $murid = Murid::create(['kelas_id' => $kelas->id, 'nama' => $nama]);

            // 3 sesi per anak: hari ini, beberapa hari lalu,
            // dan beberapa minggu lalu — saringan waktu terpakai.
            $jadwal = [0, 3, 6, 13, 27];
            $jumlahSesi = 3;
            for ($s = 0; $s < $jumlahSesi; $s++) {
                $bab = $babPilihan[$s % $babPilihan->count()];
                $soalBab = Soal::where('bab_id', $bab->id)->orderBy('id')->get();
                $pakai = $soalBab->slice($s % max(1, $soalBab->count() - 4))->take(6)->values();
                if ($pakai->count() < 2) {
                    $pakai = $soalBab->take(6)->values();
                }

                $detail = [];
                $benar = 0;
                foreach ($pakai as $so) {
                    $b = $this->acak() < $kuat;
                    if ($b) {
                        $benar++;
                    }
                    $detail[] = ['s' => $so->id, 'b' => $b];
                }

                $sesi = new HasilSesi([
                    'kelas_id' => $kelas->id,
                    'murid_id' => $murid->id,
                    'bab_id' => $bab->id,
                    'bab_judul' => $bab->judul,
                    'mode' => 'kuis',
                    'permainan' => null,
                    'skor' => null,
                    'jumlah_benar' => $benar,
                    'total_soal' => $pakai->count(),
                    'detail' => $detail,
                ]);
                $waktu = now()->subDays($jadwal[$s])->setTime(9 + $s, 15);
                $sesi->created_at = $waktu;
                $sesi->updated_at = $waktu;
                $sesi->save();
                $totalSesi++;
            }
        }

        $this->command->info("Kelas Contoh terisi: 8 murid, {$totalSesi} sesi, kode kelas {$kode}.");
    }
}
