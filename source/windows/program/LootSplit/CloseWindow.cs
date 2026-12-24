using System.Drawing;
using System.Windows.Forms;

namespace LootSplit
{
    /// <summary>Asked when the window is closed while a split or a party page is open. Yes: close it all. No: go on beside the clock.</summary>
    sealed class CloseWindow : Form
    {
        public CloseWindow(Icon icon)
        {
            Text = "Close Loot Split?"; Icon = icon; Font = new Font("Segoe UI", 10F); AutoScaleMode = AutoScaleMode.Font; AutoSize = true; AutoSizeMode = AutoSizeMode.GrowAndShrink; Padding = new Padding(20);
            FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = MinimizeBox = false; ShowInTaskbar = false; StartPosition = FormStartPosition.CenterParent;
            var words = new Label { AutoSize = true, MaximumSize = new Size(440, 0), Margin = new Padding(3, 3, 3, 16), Text = "A split or your party page is still open.\n\nYour split is saved either way. If you close Loot Split, it stops hearing the game, and the party page closes." };
            var all = new FlowLayoutPanel { AutoSize = true, FlowDirection = FlowDirection.TopDown, WrapContents = false, Dock = DockStyle.Fill };
            all.Controls.Add(words);
            all.Controls.Add(Choice("Close Loot Split", DialogResult.Yes)); all.Controls.Add(Choice("Keep it running beside the clock", DialogResult.No)); all.Controls.Add(Choice("Go back", DialogResult.Cancel));
            Controls.Add(all); CancelButton = (Button)all.Controls[3];
        }

        static Button Choice(string text, DialogResult says) => new Button { Text = text, DialogResult = says, Width = 440, Height = 38, Margin = new Padding(3, 3, 3, 5), UseVisualStyleBackColor = true };
    }
}
