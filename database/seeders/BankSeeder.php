<?php

namespace Database\Seeders;

use App\Models\Bab;
use App\Models\Soal;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class BankSeeder extends Seeder
{
    /**
     * Bank soal template dari bank-template.json (di folder yang sama).
     *
     * Aman dijalankan berulang: bank template lama (bab tanpa pemilik,
     * soal-soalnya, dan soal campuran tanpa bab) dihapus dulu lalu
     * dipasang ulang dari berkas. Bab dan soal milik guru TIDAK
     * disentuh. Hasil sesi lama yang menunjuk bab template yang
     * terhapus menjadi tanpa bab (bab_id null), tidak ikut terhapus.
     */
    public function run(): void
    {
        $path = database_path('seeders/bank-template.json');
        $data = json_decode(file_get_contents($path), true);
        if (!$data || !isset($data['bab'], $data['soal'])) {
            $this->command?->error('bank-template.json tidak ditemukan atau formatnya salah.');

            return;
        }

        DB::transaction(function () use ($data) {
            $idTemplate = Bab::whereNull('pemilik_id')->pluck('id');
            Soal::whereIn('bab_id', $idTemplate)->orWhereNull('bab_id')->delete();
            Bab::whereNull('pemilik_id')->delete();

            $peta = [];
            foreach ($data['bab'] as $b) {
                $bab = Bab::create([
                    'pemilik_id' => null,
                    'kelas' => $b['kelas'],
                    'semester' => $b['semester'],
                    'judul' => $b['judul'],
                    'urutan' => $b['urutan'] ?? 0,
                    'level' => $b['level'] ?? null,
                    'video_url' => $b['video'] ?? null,
                ]);
                $peta[$b['kunci']] = $bab->id;
            }

            foreach ($data['soal'] as $s) {
                Soal::create([
                    'bab_id' => isset($s['babKunci'], $peta[$s['babKunci']]) ? $peta[$s['babKunci']] : null,
                    'kelas' => $s['kelas'],
                    'pertanyaan' => $s['q'],
                    'media' => !empty($s['media']) ? $s['media'] : null,
                    'pilihan' => $s['pilihan'],
                    'jawaban_benar' => $s['jawaban'],
                ]);
            }
        });

        $this->command?->info('Bank template terpasang: '.count($data['bab']).' bab, '.count($data['soal']).' soal.');
    }
}
