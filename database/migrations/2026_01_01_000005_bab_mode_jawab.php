<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Kolom mode_jawab pada bab: kesempatan menjawab versi guru.
     * Kosong (null) = ikuti aturan kelas (kelas 1-2 boleh mengulang
     * sampai benar, kelas 3-6 satu kali). 'ulang' = selalu boleh
     * mengulang; 'sekali' = selalu satu kali.
     */
    public function up(): void
    {
        Schema::table('bab', function (Blueprint $table) {
            $table->string('mode_jawab', 10)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('bab', function (Blueprint $table) {
            $table->dropColumn('mode_jawab');
        });
    }
};
