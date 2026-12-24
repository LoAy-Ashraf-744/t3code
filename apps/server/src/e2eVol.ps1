param($op)
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IVol { int a(); int b(); int c(); int d(); int SetScalar(float l, Guid g); int e(); int GetScalar(out float l); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDev { int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IEnum { int a(); int GetDefault(int flow, int role, out IDev d); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumr {}
public static class Mic { static IVol V() { IDev d; Marshal.ThrowExceptionForHR(((IEnum)(new Enumr())).GetDefault(1, 0, out d)); Guid g = typeof(IVol).GUID; object o; Marshal.ThrowExceptionForHR(d.Activate(ref g, 23, IntPtr.Zero, out o)); return (IVol)o; }
 public static int Get() { float f; Marshal.ThrowExceptionForHR(V().GetScalar(out f)); return (int)Math.Round(f * 100); } public static void Set() { Marshal.ThrowExceptionForHR(V().SetScalar(1f, Guid.Empty)); } }
'@
if ($op -eq 'set') { [Mic]::Set() } else { [Mic]::Get() }
