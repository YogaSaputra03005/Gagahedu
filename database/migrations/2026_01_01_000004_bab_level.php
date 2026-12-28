<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Kolom level pada bab: 1, 2, atau 3 — dipilih guru sendiri,
     * tidak lagi selalu mengikuti kelasnya. Kosong (null) berarti
     * level mengikuti kelas seperti sebelumnya (1-2 = Level 1,
     * 3-4 = Level 2, 5-6 = Level 3).
     */
    public function up(): void
    {
        Schema::table('bab', function (Blueprint $table) {
            $table->unsignedTinyInteger('level')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('bab', function (Blueprint $table) {
            $table->dropColumn('level');
        });
    }
};
