package backend
import ("os"; "testing"; "net/http"; "io"; "crypto/sha256"; "fmt"; "path/filepath"; "os/exec"; "context"; "time"; "encoding/json")
func TestPilotExecutionV2943(t *testing.T) {
 u:=os.Getenv("LABIO_PILOT_URL"); if u=="" {t.Skip("isolated pilot only")}
 b,e:=os.ReadFile(os.Getenv("LABIO_PILOT_TOKEN_FILE")); if e!=nil {t.Fatal(e)}
 c:=New(u); token:=string(b); server:="dispatch-test"
 a,e:=c.Dispatch(token,server); if e!=nil||a==nil {t.Fatalf("dispatch: %v",e)}
 if e=c.LeaseAction(token,server,a.LeaseID,a.Revision,"RUNNING"); e!=nil {t.Fatal(e)}
 h:=&http.Client{Timeout:10*time.Second,CheckRedirect:func(*http.Request,[]*http.Request)error{return http.ErrUseLastResponse}}
 req,e:=http.NewRequest("GET",u+"/pilot/leases/"+a.LeaseID+"/input",nil); if e!=nil {t.Fatal(e)}
 req.Header.Set("Authorization","Bearer "+token)
 r,e:=h.Do(req); if e!=nil {t.Fatal(e)}; defer r.Body.Close()
 if r.StatusCode!=200 {t.Fatal(r.StatusCode)}
 data,e:=io.ReadAll(io.LimitReader(r.Body,328001)); if e!=nil||len(data)!=328000||fmt.Sprintf("%x",sha256.Sum256(data))!="1f686c6a272154bcfec1dcc2d583f1399106c0458e65060d9063b278147b0c15" {t.Fatal("input integrity",e)}
 w:=os.Getenv("LABIO_WORK"); if e=os.WriteFile(filepath.Join(w,"input.fastq"),data,0600); e!=nil {t.Fatal(e)}
 ctx,cancel:=context.WithTimeout(context.Background(),60*time.Second); defer cancel()
 cmd:=exec.CommandContext(ctx,"apptainer","exec","--containall","--cleanenv","--no-eval","--no-home","--bind",w+":/work",os.Getenv("LABIO_SIF"),"fastp","-i","/work/input.fastq","-o","/work/output.fastq","-j","/work/fastp.json","-h","/work/fastp.html","-w","2","--disable_adapter_trimming")
 cmd.Dir=w; out,e:=cmd.CombinedOutput(); if e!=nil {t.Fatalf("fastp: %v %s",e,out)}
 report,e:=os.ReadFile(filepath.Join(w,"fastp.json")); if e!=nil {t.Fatal(e)}
 var stats struct {Summary struct {Before struct {Reads int `json:"total_reads"`} `json:"before_filtering"`; After struct {Reads int `json:"total_reads"`} `json:"after_filtering"`} `json:"summary"`}
 if e=json.Unmarshal(report,&stats); e!=nil||stats.Summary.Before.Reads!=1000||stats.Summary.After.Reads!=1000 {t.Fatal("scientific output",e,stats)}
 for _,name:=range []string{"output.fastq","fastp.json","fastp.html"} { b,e:=os.ReadFile(filepath.Join(w,name)); if e!=nil||len(b)==0 {t.Fatal(name,e)}; t.Logf("%s bytes=%d sha256=%x",name,len(b),sha256.Sum256(b)) }
 if e=c.LeaseAction(token,server,a.LeaseID,a.Revision,"UPLOADING"); e!=nil {t.Fatal(e)}
 if e=os.WriteFile(filepath.Join(w,"lease.txt"),[]byte(a.LeaseID),0600); e!=nil {t.Fatal(e)}
}
