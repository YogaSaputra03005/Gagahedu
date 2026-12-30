<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LpGameSession extends Model
{
    protected $table = 'lp_game_sessions';

    protected $fillable = [
        'kelas_id',
        'murid_id',
        'second_murid_id',
        'winner_murid_id',
        'unit_id',
        'unit_title',
        'game_type',
        'correct_count',
        'total_questions',
        'score_points',
        'details',
    ];

    protected function casts(): array
    {
        return [
            'correct_count' => 'integer',
            'total_questions' => 'integer',
            'score_points' => 'integer',
            'details' => 'array',
        ];
    }

    public function kelas(): BelongsTo
    {
        return $this->belongsTo(Kelas::class, 'kelas_id');
    }

    public function murid(): BelongsTo
    {
        return $this->belongsTo(Murid::class, 'murid_id');
    }

    public function secondMurid(): BelongsTo
    {
        return $this->belongsTo(Murid::class, 'second_murid_id');
    }

    public function winnerMurid(): BelongsTo
    {
        return $this->belongsTo(Murid::class, 'winner_murid_id');
    }

    public function unit(): BelongsTo
    {
        return $this->belongsTo(LpUnit::class, 'unit_id');
    }
}
