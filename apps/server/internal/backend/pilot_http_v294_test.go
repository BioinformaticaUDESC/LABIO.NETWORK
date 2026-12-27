package backend
import ("os"; "testing"; "errors")
func TestPilotHTTPV294(t *testing.T) {
 u:=os.Getenv("LABIO_PILOT_URL"); if u=="" {t.Skip("isolated pilot only")}
 b,e:=os.ReadFile(os.Getenv("LABIO_PILOT_TOKEN_FILE")); if e!=nil {t.Fatal(e)}
 c:=New(u); token:=string(b)
 _,e=c.Dispatch("invalid","dispatch-test"); var he *HTTPError
 if !errors.As(e,&he)||he.StatusCode!=401 {t.Fatalf("invalid token: %v",e)}
 a,e:=c.Dispatch(token,"dispatch-test"); if e!=nil||a==nil {t.Fatalf("dispatch: %v",e)}
 second,e:=c.Dispatch(token,"dispatch-test"); if e!=nil||second!=nil {t.Fatalf("duplicate: %v",e)}
 for _,action:=range []string{"RENEW","RUNNING","UPLOADING","FAILED"} {
 if e=c.LeaseAction(token,"dispatch-test",a.LeaseID,a.Revision,action); e!=nil {t.Fatal(action,e)}
 }
}
