<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Kolom rincian per soal pada hasil sesi: daftar
     * {s: id soal, b: benar pada percobaan pertama}.
     * Dipakai halaman Rekap untuk analisis soal mana yang
     * paling sering salah.
     */
    public function up(): void
    {
        Schema::table('hasil_sesi', function (Blueprint $table) {
            $table->json('detail')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('hasil_sesi', function (Blueprint $table) {
            $table->dropColumn('detail');
        });
    }
};
