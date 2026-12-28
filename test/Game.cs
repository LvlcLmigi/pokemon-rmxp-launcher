// A stand-in game for the Windows check: a titled window that writes a save. With FIXED it refuses to be resized, as older RPG Maker games do.
using System; using System.Drawing; using System.IO; using System.Windows.Forms;
class Game : Form {
  Game() {
    Text = File.ReadAllText("title.txt"); ClientSize = new Size(512, 384); BackColor = Color.SeaGreen; ResizeRedraw = true; DoubleBuffered = true;
    Paint += (s, e) => { int w = ClientSize.Width, h = ClientSize.Height; e.Graphics.FillEllipse(Brushes.Gold, w * 6 / 10, h / 6, w / 4, w / 4); e.Graphics.FillRectangle(Brushes.DarkSlateGray, 0, h * 3 / 4, w, h / 4); };
    var t = new Timer { Interval = 180000 }; t.Tick += (s, e) => Close(); t.Start();
  }
#if FIXED
#pragma warning disable 649
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x46 && Visible) { // WM_WINDOWPOSCHANGING: keep the drawing area at 512 by 384
      var p = (Pos)System.Runtime.InteropServices.Marshal.PtrToStructure(m.LParam, typeof(Pos));
      if ((p.flags & 1) == 0) { bool bars = (GetWindowLong(Handle, -16) & 0xC00000) != 0; var f = bars ? SizeFromClientSize(new Size(512, 384)) : new Size(512, 384); p.cx = f.Width; p.cy = f.Height; System.Runtime.InteropServices.Marshal.StructureToPtr(p, m.LParam, false); }
    }
    base.WndProc(ref m);
  }
  [System.Runtime.InteropServices.DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  struct Pos { public IntPtr h, after; public int x, y, cx, cy; public uint flags; }
#endif
  [STAThread] static void Main() {
    var d = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Oddly Named Saves");
    Directory.CreateDirectory(d); File.Copy("seed.dat", Path.Combine(d, "Game.rxdata"), true); File.SetLastWriteTime(Path.Combine(d, "Game.rxdata"), DateTime.Now);
    Application.Run(new Game());
  }
}
