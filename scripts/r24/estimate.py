"""Reproduce the staged, unapproved R24 quote offline. No key, HTTP, or live requests."""
import csv
import sys
from decimal import Decimal as D, ROUND_CEILING
from pathlib import Path

# RouterAI endpoint prices in RUB per text token. No cached input discounts.
rates = (
    ('qwen/qwen3.5-flash-02-23', 'alibaba', D('0.00000699606765'), D('0.0000279842706')),
    ('deepseek/deepseek-v4-pro-0813', 'baidu', D('0.00008274389131008'), D('0.00024823167393024')),
)
stages = {'pilot': (2, 1), 'selection': (16, 4), 'independent': (120, 16)}
limits = ((1200, 256), (4500, 1600))
totals = {}
with Path(sys.argv[1]).open('x') as out:
    table = csv.writer(out, lineterminator='\n')
    table.writerow(['stage', 'model', 'provider', 'pairs', 'generation', 'pair_in', 'pair_out', 'gen_in',
                    'gen_out', 'RUB_input_token', 'RUB_output_token', 'RUB_at_limits', 'reserve_RUB'])
    for stage, counts in stages.items():
        input_count, output_count = [sum(n * size for n, size in zip(counts, field)) for field in zip(*limits)]
        estimates = []
        for model, tag, pin, pout in rates:
            cost = input_count * pin + output_count * pout
            cap = (cost * D('1.25')).quantize(D('0.01'), rounding=ROUND_CEILING)
            table.writerow([stage, model, tag, *counts, *limits[0], *limits[1], pin, pout, cost, cap])
            estimates.append(cap)
        # One independent arm only. The two rows for this stage are alternatives.
        totals[stage] = max(estimates) if stage == 'independent' else sum(estimates)
requests = sum(sum(c) * (1 if s == 'independent' else len(rates)) for s, c in stages.items())
assert requests == 182 and all(number > 0 for number in totals.values())
print(totals, sum(totals.values()), requests)
