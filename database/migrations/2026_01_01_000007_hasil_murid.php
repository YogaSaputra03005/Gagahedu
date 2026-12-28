<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Kolom murid pada hasil sesi: sesi yang dimainkan satu anak
     * menempel ke murid itu; sesi kelas bersama murid_id-nya kosong.
     * Inilah fondasi data untuk halaman wali murid nanti: akun wali
     * akan ditautkan ke satu murid dan membaca hasil murid itu saja.
     * Murid terhapus -> sesi menjadi sesi kelas (nullOnDelete).
     */
    public function up(): void
    {
        Schema::table('hasil_sesi', function (Blueprint $table) {
            $table->foreignId('murid_id')->nullable()->after('kelas_id')
                ->constrained('murid')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('hasil_sesi', function (Blueprint $table) {
            $table->dropForeign(['murid_id']);
            $table->dropColumn('murid_id');
        });
    }
};
