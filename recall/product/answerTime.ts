/** A monotonic, per-card stopwatch. No keystrokes or focus events are persisted. */
export class AnswerTime {
  private start?:number;
  private total=0;
  private touched=false;
  constructor(private readonly now:()=>number) {}
  pulse(active:boolean) {
    const t=this.now();
    if (this.start!==undefined) this.total+=Math.min(30000,Math.max(0,t-this.start));
    this.touched ||= active;
    this.start=active?t:undefined;
  }
  finish(){
    this.pulse(false);
    return this.touched ? Math.min(86400000,Math.floor(this.total)) : undefined;
  }
}
