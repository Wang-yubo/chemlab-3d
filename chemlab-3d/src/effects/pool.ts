/**
 * 固定容量粒子池的空闲索引栈。
 *
 * 背景：特效池原先用 `pool.find(!active)` 或全量扫描分配粒子，
 * 在高密度（500 个/秒）时是 O(n) 甚至 O(n²)。改为空闲栈后分配/回收都是 O(1)。
 */
export class IndexPool {
  private free: number[] = [];

  constructor(private cap: number) {
    this.reset(cap);
  }

  reset(cap: number = this.cap): void {
    this.cap = cap;
    this.free.length = 0;
    for (let i = cap - 1; i >= 0; i--) this.free.push(i);
  }

  take(): number | undefined {
    return this.free.pop();
  }

  give(index: number): void {
    if (index >= 0 && index < this.cap) this.free.push(index);
  }

  get available(): number {
    return this.free.length;
  }
}