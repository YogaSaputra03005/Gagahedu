<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Judul bab dibekukan ke setiap sesi hasil main. Guru boleh
     * menghapus babnya kapan saja; riwayat dan rekap anak tetap
     * menyebut nama bab aslinya, tidak berubah jadi Campuran.
     * Sesi lama diisi ulang dari bab yang masih ada.
     */
    public function up(): void
    {
        Schema::table('hasil_sesi', function (Blueprint $table) {
            $table->string('bab_judul')->nullable()->after('bab_id');
        });

        DB::statement(
            'UPDATE hasil_sesi JOIN bab ON bab.id = hasil_sesi.bab_id '
            . 'SET hasil_sesi.bab_judul = bab.judul '
            . 'WHERE hasil_sesi.bab_id IS NOT NULL'
        );
    }

    public function down(): void
    {
        Schema::table('hasil_sesi', function (Blueprint $table) {
            $table->dropColumn('bab_judul');
        });
    }
};
