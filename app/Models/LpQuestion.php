<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LpQuestion extends Model
{
    protected $table = 'lp_questions';

    protected $fillable = [
        'unit_id',
        'game_type',
        'prompt_id',
        'english_text',
        'phonetic_hint',
        'options',
        'illustration_key',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'options' => 'array',
            'sort_order' => 'integer',
        ];
    }

    public function unit(): BelongsTo
    {
        return $this->belongsTo(LpUnit::class, 'unit_id');
    }
}
