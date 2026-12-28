// A stand-in game for the Windows check: a titled window that writes a save and closes itself.
using System; using System.Drawing; using System.IO; using System.Windows.Forms;
class Game : Form {
  Game() {
    Text = "Pokemon Moss Hollow"; ClientSize = new Size(512, 384); BackColor = Color.SeaGreen;
    Paint += (s, e) => { e.Graphics.FillEllipse(Brushes.Gold, 300, 60, 120, 120); e.Graphics.FillRectangle(Brushes.DarkSlateGray, 0, 280, 512, 104); };
    var t = new Timer { Interval = 10000 }; t.Tick += (s, e) => Close(); t.Start();
  }
  [STAThread] static void Main() {
    var d = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Oddly Named Saves");
    Directory.CreateDirectory(d); File.Copy("seed.dat", Path.Combine(d, "Game.rxdata"), true); File.SetLastWriteTime(Path.Combine(d, "Game.rxdata"), DateTime.Now);
    Application.Run(new Game());
  }
}
