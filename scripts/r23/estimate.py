"""Offline estimate from the three approved-to-display public list prices, no HTTP client."""
import csv, sys
from decimal import Decimal as D, ROUND_CEILING
from pathlib import Path

prices={
    'openai/gpt-5.4': ('0.000269079525','0.00161447715'),
    'anthropic/claude-sonnet-4.6':('0.00032289543','0.00161447715'),
    'google/gemini-3.1-pro-preview':('0.00021526362','0.00129158172')
}
# Each line is a separate possible authorization. Pilot sources are development-only.
arms=[('dev pilot',8,4500,1600),('96 sources x 2 generation systems',192,4500,1600),
      ('120 new pairs x 1 model pass',120,1200,256)]
subtotal=D(0)
with Path(sys.argv[1]).open('x') as out:
    table=csv.writer(out,lineterminator='\n')
    table.writerow(['model','scope','attempts','input_max','output_including_thinking_max','RUB_input_token','RUB_output_token','RUB_at_limits','RUB_with_25pct_round_up'])
    for model,(pin,pout) in prices.items():
        for arm,n,x,y in arms:
            cost=(x*D(pin)+y*D(pout))*n
            subtotal+=cost
            table.writerow([model,arm,n,x,y,pin,pout,cost,(cost*D('1.25')).to_integral_value(rounding=ROUND_CEILING)])
assert len(prices)*sum(a[1] for a in arms)==960
print(subtotal,(subtotal*D('1.25')).to_integral_value(rounding=ROUND_CEILING))
